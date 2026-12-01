import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionDistPath = path.resolve(__dirname, "../apps/extension/dist");

test.describe("MV3 Extension isolation, conflict prevention, session memory & reset safety", () => {
  test("verifies least-privilege manifest (no <all_urls>, no official domains, no cookies/debugger)", () => {
    const manifestRaw = readFileSync(path.join(extensionDistPath, "manifest.json"), "utf8");
    const manifest = JSON.parse(manifestRaw) as {
      manifest_version: number;
      permissions: string[];
      host_permissions: string[];
    };

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).not.toContain("<all_urls>");
    expect(manifest.permissions).not.toContain("cookies");
    expect(manifest.permissions).not.toContain("history");
    expect(manifest.permissions).not.toContain("debugger");
    expect(manifest.host_permissions).toEqual(["http://127.0.0.1/*"]);
  });

  test("blocks mid-preview DOM value conflict, drops unpersisted profile on panel close, and wipes logs on reset", async () => {
    const userDataDir = mkdtempSync(path.join(tmpdir(), "taxbuddy-ext-safety-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extensionDistPath}`,
        `--load-extension=${extensionDistPath}`
      ]
    });

    try {
      let [sw] = context.serviceWorkers();
      if (!sw) {
        sw = await context.waitForEvent("serviceworker");
      }
      const extensionId = sw.url().split("/")[2]!;

      const demoPage = await context.newPage();
      await demoPage.goto("http://127.0.0.1:4173");
      const demoTabId = await sw.evaluate(async () => {
        const tabs = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
        return tabs[0]?.id ?? null;
      });

      const sidePanel = await context.newPage();
      await sidePanel.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}`);

      // 1. Load synthetic fixture, grant read consent, and run Dry-Run preview on empty form
      await sidePanel.getByTestId("load-synthetic-fixture-btn").click();
      await sidePanel.getByTestId("read-consent-checkbox").check();
      await sidePanel.getByTestId("dry-run-preview-btn").click();
      await expect(sidePanel.getByTestId("confirmation-panel")).toBeVisible();

      // 2. Mutate demo form value ("北京市") AFTER preview but BEFORE user clicks Confirm!
      await demoPage.locator('[data-taxbuddy-field="rent-work-city"]').fill("北京市");

      // 3. Clicking Confirm MUST detect live conflict and refuse to overwrite "北京市"!
      await sidePanel.getByTestId("confirm-write-btn").click();
      await expect(sidePanel.getByTestId("error-banner")).toContainText("FIELD_CONFLICT");
      await expect(demoPage.locator('[data-taxbuddy-field="rent-work-city"]')).toHaveValue(
        "北京市"
      );

      // 4. Verify chrome.storage.local stores ONLY redacted activity logs, NEVER raw TaxProfile values
      const rawStorageDump = await sw.evaluate(async () => {
        const all = await chrome.storage.local.get(null);
        return JSON.stringify(all);
      });
      expect(rawStorageDump).not.toContain("fixture-shanghai-renter-2026");
      expect(rawStorageDump).not.toContain("林示例");
      expect(rawStorageDump).not.toContain("上海市");
      expect(rawStorageDump).not.toContain("28000.00"); // Medical out-of-pocket amount never persisted!
      expect(rawStorageDump).not.toContain("2023-07"); // Child birth month never persisted!

      // 5. Close side panel and reopen -> active session profile is NOT persisted (requires re-entry)
      await sidePanel.close();
      const reopenedPanel = await context.newPage();
      await reopenedPanel.goto(
        `chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}`
      );
      await expect(reopenedPanel.getByTestId("plan-status")).toHaveText("blocked");

      // 6. Click Reset All -> clears activity history in chrome.storage.local
      await reopenedPanel.getByTestId("reset-all-btn").click();
      await reopenedPanel.getByTestId("tab-activity-btn").click();
      await expect(reopenedPanel.getByTestId("activity-log-section")).toContainText("暂无活动记录");
    } finally {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
