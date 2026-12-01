import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const checkOnly = process.argv.includes("--check");

const SKILL_NAMES = ["taxbuddy", "taxbuddy-browser", "taxbuddy-mobile"];
const PLUGIN_VERSION = "0.1.0";

const agentPluginsManifest = {
  $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  name: "taxbuddy",
  version: PLUGIN_VERSION,
  description:
    "TaxBuddy (抵税棒棒棒) layered China IIT deduction screening, bonus comparison, evidence guidance, and surface safety skills (common core + browser + mobile).",
  author: {
    name: "Halton Huo"
  },
  repository: "https://github.com/halton/TaxBuddy",
  license: "MIT",
  keywords: ["taxbuddy", "china-iit", "tax-deduction", "browser-extension", "mobile-automation"]
};

const claudePluginManifest = {
  name: "taxbuddy",
  version: PLUGIN_VERSION,
  description:
    "TaxBuddy (抵税棒棒棒) layered China IIT deduction screening, bonus comparison, evidence guidance, and surface safety skills (common core + browser + mobile).",
  author: {
    name: "Halton Huo"
  },
  repository: "https://github.com/halton/TaxBuddy",
  license: "MIT",
  keywords: ["taxbuddy", "china-iit", "tax-deduction", "browser-extension", "mobile-automation"]
};

const marketplaceCatalog = {
  name: "taxbuddy-marketplace",
  owner: {
    name: "Halton Huo"
  },
  metadata: {
    description: "Official TaxBuddy (抵税棒棒棒) multi-surface Agent Skills & Plugins catalog",
    version: PLUGIN_VERSION
  },
  plugins: [
    {
      name: "taxbuddy",
      description:
        "Layered China IIT deduction screening, annual bonus comparison, evidence guidance, and Browser/Mobile execution guardrails.",
      version: PLUGIN_VERSION,
      license: "MIT",
      source: "./plugins/taxbuddy"
    }
  ]
};

function serializeJson(obj) {
  return `${JSON.stringify(obj, null, 2)}\n`;
}

function listFilesRecursive(dir, base = dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...listFilesRecursive(full, base));
    } else if (stat.isFile()) {
      results.push(path.relative(base, full));
    }
  }
  return results.sort();
}

const jsonTargets = [
  {
    relPath: "plugins/taxbuddy/plugin.json",
    expectedObject: agentPluginsManifest,
    expectedContent: serializeJson(agentPluginsManifest)
  },
  {
    relPath: "plugins/taxbuddy/.claude-plugin/plugin.json",
    expectedObject: claudePluginManifest,
    expectedContent: serializeJson(claudePluginManifest)
  },
  {
    relPath: ".github/plugin/marketplace.json",
    expectedObject: marketplaceCatalog,
    expectedContent: serializeJson(marketplaceCatalog)
  },
  {
    relPath: ".claude-plugin/marketplace.json",
    expectedObject: marketplaceCatalog,
    expectedContent: serializeJson(marketplaceCatalog)
  }
];

if (!checkOnly) {
  for (const target of jsonTargets) {
    const fullPath = path.join(rootDir, target.relPath);
    mkdirSync(path.dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, target.expectedContent, "utf8");
  }

  const destSkillsRoot = path.join(rootDir, "plugins/taxbuddy/skills");
  rmSync(destSkillsRoot, { recursive: true, force: true });
  mkdirSync(destSkillsRoot, { recursive: true });

  for (const skillName of SKILL_NAMES) {
    const srcSkillDir = path.join(rootDir, "skills", skillName);
    const destSkillDir = path.join(destSkillsRoot, skillName);
    cpSync(srcSkillDir, destSkillDir, { recursive: true });
  }
  console.log("Synced plugins/taxbuddy/ and marketplace.json catalogs from canonical skills/*.");
} else {
  const errors = [];
  for (const target of jsonTargets) {
    const fullPath = path.join(rootDir, target.relPath);
    if (!existsSync(fullPath)) {
      errors.push(`Missing generated manifest: ${target.relPath}`);
      continue;
    }
    const actual = readFileSync(fullPath, "utf8");
    let normalizedActual = "";
    try {
      normalizedActual = serializeJson(JSON.parse(actual));
    } catch {
      errors.push(`Invalid JSON in ${target.relPath}`);
      continue;
    }
    if (normalizedActual !== serializeJson(target.expectedObject)) {
      errors.push(`Manifest out of sync: ${target.relPath} (run pnpm skill:sync)`);
    }
  }

  for (const skillName of SKILL_NAMES) {
    const srcDir = path.join(rootDir, "skills", skillName);
    const destDir = path.join(rootDir, "plugins/taxbuddy/skills", skillName);
    const srcFiles = listFilesRecursive(srcDir);
    const destFiles = listFilesRecursive(destDir);
    if (JSON.stringify(srcFiles) !== JSON.stringify(destFiles)) {
      errors.push(
        `Skill file tree mismatch for ${skillName}: src=${srcFiles.join(",")} dest=${destFiles.join(",")}`
      );
      continue;
    }
    for (const rel of srcFiles) {
      const srcBuf = readFileSync(path.join(srcDir, rel));
      const destBuf = readFileSync(path.join(destDir, rel));
      if (!srcBuf.equals(destBuf)) {
        errors.push(`Synced skill file drifted: plugins/taxbuddy/skills/${skillName}/${rel}`);
      }
    }
  }

  if (errors.length > 0) {
    console.error("Marketplace & skill parity check failed:");
    for (const err of errors) {
      console.error(` - ${err}`);
    }
    process.exit(1);
  }
  console.log(
    "PASS: Marketplace manifests and plugins/taxbuddy/skills/* match canonical skills/*."
  );
}
