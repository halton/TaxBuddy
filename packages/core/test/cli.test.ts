import { describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";

describe("@taxbuddy/core local CLI entry point", () => {
  it("outputs validated FilingPlan JSON and active layered skills for synthetic fixtures", () => {
    const res = runCli([
      "--fixture",
      "shanghaiRenterWithChildAndParent",
      "--surface",
      "mobile",
      "--format",
      "json"
    ]);
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      ok: boolean;
      surface: string;
      activeSkills: string[];
      plan: { status: string; ruleSetVersion: string };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.surface).toBe("mobile");
    expect(parsed.activeSkills).toEqual(["taxbuddy", "taxbuddy-mobile"]);
    expect(parsed.plan.status).toBe("ready");
    expect(parsed.plan.ruleSetVersion).toBe("mock-2026.1");
  });

  it("outputs 5-part redacted Markdown summary and fails explicitly on unknown fixture", () => {
    const mdRes = runCli(["--fixture", "shanghaiRenterWithChildAndParent", "--format", "markdown"]);
    expect(mdRes.exitCode).toBe(0);
    expect(mdRes.stdout).toContain("## 1. 范围与假设");
    expect(mdRes.stdout).toContain("模拟数据，仅用于功能演示，不可用于实际税务申报。");

    const badRes = runCli(["--fixture", "nonExistentFixture"]);
    expect(badRes.exitCode).toBe(1);
    expect(JSON.parse(badRes.stdout).errorCode).toBe("INVALID_USER_INPUT");
  });
});
