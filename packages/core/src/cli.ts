#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseTaxProfile } from "@taxbuddy/tax-domain";
import {
  exportRedactedPreparationSummary,
  generateFilingPlan,
  SYNTHETIC_DEMO_PROFILES
} from "./index.js";

interface CliArgs {
  fixture?: string;
  inputPath?: string;
  format: "json" | "markdown";
  surface: "core" | "browser" | "mobile";
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  let fixture: string | undefined;
  let inputPath: string | undefined;
  let format: "json" | "markdown" = "json";
  let surface: "core" | "browser" | "mobile" = "core";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--fixture") {
      fixture = argv[i + 1];
      i += 1;
    } else if (arg === "--input") {
      inputPath = argv[i + 1];
      i += 1;
    } else if (arg === "--format") {
      const next = argv[i + 1];
      if (next === "json" || next === "markdown") {
        format = next;
      }
      i += 1;
    } else if (arg === "--surface") {
      const next = argv[i + 1];
      if (next === "core" || next === "browser" || next === "mobile") {
        surface = next;
      }
      i += 1;
    }
  }

  return { fixture, inputPath, format, surface };
}

export function runCli(argv: readonly string[]): { exitCode: number; stdout: string } {
  const args = parseCliArgs(argv);
  let rawProfile: unknown;

  if (args.fixture) {
    const found = SYNTHETIC_DEMO_PROFILES[args.fixture];
    if (!found) {
      return {
        exitCode: 1,
        stdout: JSON.stringify(
          {
            ok: false,
            errorCode: "INVALID_USER_INPUT",
            messageZh: `未知的合成演示档案名称：${args.fixture}`
          },
          null,
          2
        )
      };
    }
    rawProfile = found;
  } else if (args.inputPath) {
    try {
      rawProfile = JSON.parse(readFileSync(args.inputPath, "utf8"));
    } catch (e) {
      return {
        exitCode: 1,
        stdout: JSON.stringify(
          {
            ok: false,
            errorCode: "SCHEMA_VALIDATION_FAILED",
            messageZh: `读取或解析输入 JSON 失败：${e instanceof Error ? e.message : String(e)}`
          },
          null,
          2
        )
      };
    }
  } else {
    rawProfile = SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent;
  }

  const profileRes = parseTaxProfile(rawProfile);
  if (!profileRes.ok) {
    return {
      exitCode: 1,
      stdout: JSON.stringify(
        {
          ok: false,
          errorCode: profileRes.error.code,
          messageZh: profileRes.error.userMessageZh
        },
        null,
        2
      )
    };
  }

  const planRes = generateFilingPlan(profileRes.value);
  if (!planRes.ok) {
    return {
      exitCode: 1,
      stdout: JSON.stringify(
        {
          ok: false,
          errorCode: planRes.error.code,
          messageZh: planRes.error.userMessageZh
        },
        null,
        2
      )
    };
  }

  const summaryMarkdown = exportRedactedPreparationSummary(planRes.value.plan);
  if (args.format === "markdown") {
    return { exitCode: 0, stdout: summaryMarkdown };
  }

  const activeSkills =
    args.surface === "browser"
      ? ["taxbuddy", "taxbuddy-browser"]
      : args.surface === "mobile"
        ? ["taxbuddy", "taxbuddy-mobile"]
        : ["taxbuddy"];

  return {
    exitCode: 0,
    stdout: JSON.stringify(
      {
        ok: true,
        schemaVersion: "1.0",
        surface: args.surface,
        activeSkills,
        plan: planRes.value.plan,
        redactedSummaryMarkdown: summaryMarkdown
      },
      null,
      2
    )
  };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("/cli.js") || process.argv[1].endsWith("/taxbuddy-core.mjs"));

if (isDirectEntry) {
  const result = runCli(process.argv.slice(2));
  process.stdout.write(`${result.stdout}\n`);
  process.exit(result.exitCode);
}
