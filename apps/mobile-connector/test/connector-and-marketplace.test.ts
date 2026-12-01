import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateFilingPlan, SYNTHETIC_DEMO_PROFILES } from "@taxbuddy/core";
import { ManualClock } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import { InProcessMobileConnectorMock } from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

describe("@taxbuddy/mobile-connector & Marketplace packaging parity", () => {
  it("runs InProcessMobileConnectorMock dry-run with zero network listener or real device access", async () => {
    const clock = new ManualClock("2026-04-06T09:00:00.000Z");
    const connector = new InProcessMobileConnectorMock(clock);
    expect(connector.getStatus()).toEqual({
      mode: "in_process_mock_only",
      networkListenerActive: false,
      realDeviceAccessActive: false
    });

    const bundle = generateFilingPlan(SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!, {
      clock
    });
    expect(bundle.ok).toBe(true);
    if (!bundle.ok) return;

    const autoRes = await connector.dryRunFilingPlan(
      bundle.value.plan,
      bundle.value.resolvedValuesByFieldId
    );
    expect(autoRes.ok).toBe(true);
    if (autoRes.ok) {
      expect(autoRes.value.platform).toBe("mock");
      expect(autoRes.value.actions[0]?.proposedChanges.length).toBeGreaterThan(0);
    }
  });

  it("validates Agent Plugins 1.0 plugin.json, Claude marketplace.json, GitHub marketplace.json, and synced skills", () => {
    const out = execFileSync("node", ["scripts/sync-marketplace.mjs", "--check"], {
      cwd: repoRoot,
      encoding: "utf8"
    });
    expect(out).toContain("PASS:");

    const pluginJson = JSON.parse(
      readFileSync(path.join(repoRoot, "plugins/taxbuddy/plugin.json"), "utf8")
    ) as { $schema: string; name: string; license: string };
    expect(pluginJson.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    expect(pluginJson.name).toBe("taxbuddy");
    expect(pluginJson.license).toBe("MIT");

    const ghMarketplace = JSON.parse(
      readFileSync(path.join(repoRoot, ".github/plugin/marketplace.json"), "utf8")
    ) as { name: string; plugins: Array<{ name: string; source: string }> };
    const claudeMarketplace = JSON.parse(
      readFileSync(path.join(repoRoot, ".claude-plugin/marketplace.json"), "utf8")
    );
    expect(ghMarketplace).toEqual(claudeMarketplace);
    expect(ghMarketplace.name).toBe("taxbuddy-marketplace");
    expect(ghMarketplace.plugins[0]?.source).toBe("./plugins/taxbuddy");
  });
});
