import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect, test } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extensionDistPath = path.resolve(__dirname, "../apps/extension/dist");

test.describe("MV3 Browser Extension no-key vertical slice", () => {
  test("completes Chinese intake -> dry-run (0 autosave) -> confirmation -> fill -> read-back & blocks unknown layout", async () => {
    const userDataDir = mkdtempSync(path.join(tmpdir(), "taxbuddy-ext-e2e-"));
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
      expect(extensionId).toBeTruthy();

      // 1. Open local synthetic demo page
      const demoPage = await context.newPage();
      await demoPage.goto("http://127.0.0.1:4173");
      await expect(demoPage.getByTestId("autosave-count")).toHaveText("0");
      await expect(demoPage.getByTestId("submission-status")).toHaveAttribute(
        "data-submitted",
        "false"
      );

      // Query actual Chrome tabId from MV3 service worker
      const demoTabId = await sw.evaluate(async () => {
        const tabs = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
        return tabs[0]?.id ?? null;
      });
      expect(demoTabId).not.toBeNull();

      // 2. Open Extension Side Panel bound to demoTabId
      const sidePanel = await context.newPage();
      await sidePanel.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}`);
      await expect(sidePanel.getByTestId("mock-warning-banner")).toContainText(
        "模拟数据，仅用于功能演示"
      );

      // 3. Load synthetic profile -> verify candidates, bonus comparison, and evidence checklist
      await sidePanel.getByTestId("load-synthetic-fixture-btn").click();
      await expect(sidePanel.getByTestId("plan-status")).toHaveText("ready");
      await expect(sidePanel.getByTestId("bonus-recommended-option")).toHaveText("separate");
      await expect(sidePanel.getByTestId("evidence-list")).toContainText(
        "自法定汇算清缴期结束后保存五年"
      );

      // 4. Attempting dry-run WITHOUT read consent must fail closed!
      await sidePanel.getByTestId("dry-run-preview-btn").click();
      await expect(sidePanel.getByTestId("error-banner")).toContainText("AUTHORIZATION_INVALID");
      await expect(demoPage.getByTestId("autosave-count")).toHaveText("0");

      // 5. Grant read consent -> run dry-run -> verify 0 autosave side effects on demo form!
      await sidePanel.getByTestId("read-consent-checkbox").check();
      await sidePanel.getByTestId("dry-run-preview-btn").click();
      await expect(sidePanel.getByTestId("confirmation-panel")).toBeVisible();
      await expect(demoPage.getByTestId("autosave-count")).toHaveText("0");

      // 6. Explicitly confirm & execute -> verify demo fields populated, read-back verified, and submit NEVER clicked!
      await sidePanel.getByTestId("confirm-write-btn").click();
      await expect(sidePanel.getByTestId("execution-evidence-card")).toContainText(
        "回读通过：true"
      );
      await expect(demoPage.locator('[data-taxbuddy-field="rent-work-city"]')).toHaveValue(
        "上海市"
      );
      await expect(demoPage.locator('[data-taxbuddy-field="rent-city-tier"]')).toHaveValue(
        "tier_1500"
      );
      await expect(demoPage.locator('[data-taxbuddy-field="bonus-tax-election"]')).toHaveValue(
        "separate"
      );
      await expect(demoPage.getByTestId("submission-status")).toHaveAttribute(
        "data-submitted",
        "false"
      );
      const autosaveAfterWrite = Number(await demoPage.getByTestId("autosave-count").textContent());
      expect(autosaveAfterWrite).toBeGreaterThan(0);

      // 7. Navigate demo tab to unknown drifted layout -> verify fail-closed PAGE_INCOMPATIBLE!
      await demoPage.goto("http://127.0.0.1:4173/?variant=unknown-layout");
      await sidePanel.getByTestId("dry-run-preview-btn").click();
      await expect(sidePanel.getByTestId("error-banner")).toContainText("PAGE_INCOMPATIBLE");

      // 8. Check Options page disclosure
      const optionsPage = await context.newPage();
      await optionsPage.goto(`chrome-extension://${extensionId}/options.html`);
      await expect(optionsPage.getByTestId("ai-mode-disclosure")).toContainText("MockAIProvider");
    } finally {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test("loads unpacked MV3 extension and completes smoke fill in installed Microsoft Edge when present", async () => {
    test.skip(
      !existsSync("/Applications/Microsoft Edge.app"),
      "Microsoft Edge.app not installed on this runner"
    );

    const userDataDir = mkdtempSync(path.join(tmpdir(), "taxbuddy-edge-e2e-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "msedge",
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
      expect(extensionId).toBeTruthy();

      const demoPage = await context.newPage();
      await demoPage.goto("http://127.0.0.1:4173");
      const demoTabId = await sw.evaluate(async () => {
        const tabs = await chrome.tabs.query({ url: "http://127.0.0.1/*" });
        return tabs[0]?.id ?? null;
      });

      const sidePanel = await context.newPage();
      await sidePanel.goto(`chrome-extension://${extensionId}/sidepanel.html?tabId=${demoTabId}`);
      await sidePanel.getByTestId("load-synthetic-fixture-btn").click();
      await sidePanel.getByTestId("read-consent-checkbox").check();
      await sidePanel.getByTestId("dry-run-preview-btn").click();
      await expect(sidePanel.getByTestId("confirmation-panel")).toBeVisible();
      await sidePanel.getByTestId("confirm-write-btn").click();
      await expect(sidePanel.getByTestId("execution-evidence-card")).toContainText(
        "回读通过：true"
      );
      await expect(demoPage.locator('[data-taxbuddy-field="rent-work-city"]')).toHaveValue(
        "上海市"
      );
    } finally {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
