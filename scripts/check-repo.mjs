import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";

const rootDir = process.cwd();

const forbiddenPathPatterns = [
  /(^|\/)\.env($|\.)/,
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)playwright-report\//,
  /(^|\/)test-results\//,
  /\.skill$/,
  /\.tsbuildinfo$/
];

const allowedEnvExamples = new Set([".env.example"]);

const secretPatterns = [
  /\bghp_[A-Za-z0-9]{20,}\b/,
  /\bgho_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/
];

const gitFilesOutput = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  {
    cwd: rootDir,
    encoding: "utf8"
  }
);

const files = gitFilesOutput
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean);

const errors = [];

for (const relPath of files) {
  if (!allowedEnvExamples.has(relPath)) {
    for (const pattern of forbiddenPathPatterns) {
      if (pattern.test(relPath)) {
        errors.push(`Forbidden tracked/unstaged artifact path: ${relPath}`);
      }
    }
  }

  const fullPath = path.join(rootDir, relPath);
  let stats;
  try {
    stats = statSync(fullPath);
  } catch {
    continue;
  }
  if (!stats.isFile()) {
    continue;
  }
  const maxBytes = relPath === "pnpm-lock.yaml" ? 5 * 1024 * 1024 : 1024 * 1024;
  if (stats.size > maxBytes) {
    errors.push(`File exceeds safety size threshold: ${relPath} (${stats.size} bytes)`);
    continue;
  }

  const content = readFileSync(fullPath, "utf8");
  for (const secretRegex of secretPatterns) {
    if (secretRegex.test(content)) {
      errors.push(`Potential secret token matched in ${relPath}: ${secretRegex}`);
    }
  }
}

for (const requiredSkill of [
  "skills/taxbuddy/SKILL.md",
  "skills/taxbuddy-browser/SKILL.md",
  "skills/taxbuddy-mobile/SKILL.md"
]) {
  const skillPath = path.join(rootDir, requiredSkill);
  const text = readFileSync(skillPath, "utf8");
  if (!text.startsWith("---\nname: ")) {
    errors.push(`Invalid frontmatter in ${requiredSkill}`);
  }
}

if (errors.length > 0) {
  console.error("Repository hygiene check failed:");
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

console.log(
  `PASS: Checked ${files.length} repository files (no secrets, forbidden artifacts, or broken skill headers).`
);
