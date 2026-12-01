import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

describe("Repository documentation, brand SVG assets, and script accuracy", () => {
  const requiredFiles = [
    "README.md",
    "README.zh-CN.md",
    "CONTRIBUTING.md",
    "SECURITY.md",
    "LICENSE",
    ".env.example",
    "assets/logo.svg",
    "assets/logo-mark.svg",
    "assets/logo-horizontal.svg",
    "assets/favicon.svg",
    "assets/brand.md",
    "docs/PRODUCT.md",
    "docs/ARCHITECTURE.md",
    "docs/SECURITY.md",
    "docs/PRIVACY.md",
    "docs/AUTOMATION-SAFETY.md",
    "docs/TAX-RULES.md",
    "docs/MOBILE-AUTOMATION.md",
    "docs/SKILL-ADAPTERS.md",
    "docs/ROADMAP.md"
  ];

  it("contains all required root, docs/, and assets/ deliverables", () => {
    for (const rel of requiredFiles) {
      expect(existsSync(path.join(repoRoot, rel)), `Missing required file: ${rel}`).toBe(true);
    }

    for (const svgRel of [
      "assets/logo.svg",
      "assets/logo-mark.svg",
      "assets/logo-horizontal.svg",
      "assets/favicon.svg"
    ]) {
      const svg = readFileSync(path.join(repoRoot, svgRel), "utf8");
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg.trim().endsWith("</svg>")).toBe(true);
    }
  });

  it("resolves relative file links in README.md and README.zh-CN.md and matches package.json scripts", () => {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    for (const expectedScript of [
      "build",
      "lint",
      "typecheck",
      "test",
      "test:e2e",
      "format:check",
      "skill:sync",
      "skill:check",
      "taxbuddy:cli",
      "check:repo"
    ]) {
      expect(pkg.scripts[expectedScript]).toBeDefined();
    }

    for (const readmeRel of ["README.md", "README.zh-CN.md"]) {
      const text = readFileSync(path.join(repoRoot, readmeRel), "utf8");
      expect(text).toContain("MOCK DATA — NOT FOR TAX FILING");
      expect(text).toContain("模拟数据，仅用于功能演示，不可用于实际税务申报。");

      for (const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
        const link = match[1]!;
        if (!link.includes("://") && !link.startsWith("#")) {
          const target = path.resolve(repoRoot, link.split("#")[0]!);
          expect(existsSync(target), `Broken link in ${readmeRel}: ${link}`).toBe(true);
        }
      }
    }
  });
});
