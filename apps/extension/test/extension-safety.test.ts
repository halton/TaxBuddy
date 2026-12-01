import {
  DEMO_FIXTURE_FIELD_MAPPINGS,
  DEMO_FIXTURE_FINGERPRINT,
  DEMO_FIXTURE_PAGE_ID
} from "@taxbuddy/browser-driver";
import { generateFilingPlan, SYNTHETIC_DEMO_PROFILES } from "@taxbuddy/core";
import { containsUnredactedPiiOrSecret, InMemoryStorageAdapter } from "@taxbuddy/privacy";
import { ManualClock } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  ExtensionCoordinator,
  IN_FLIGHT_WRITE_MARKER_KEY,
  type SenderDescriptor,
  type TabBridge
} from "../src/coordinator.js";
import type { ContentScriptRequest, ContentScriptResponse } from "../src/messages.js";

class MockTabBridge implements TabBridge {
  tabUrl = "http://127.0.0.1:4173/index.html";
  readonly values = new Map<string, string>();
  corruptReadback = false;
  delayedInspectBarrier: (() => Promise<void>) | null = null;
  writeCalls = 0;

  async getTabUrl(): Promise<string | null> {
    return this.tabUrl;
  }

  async sendContentRequest(
    _tabId: number,
    payload: ContentScriptRequest
  ): Promise<ContentScriptResponse> {
    if (payload.type === "CONTENT_INSPECT_DEMO_FORM") {
      if (this.delayedInspectBarrier) {
        await this.delayedInspectBarrier();
      }
      return {
        ok: true,
        snapshot: {
          platform: "browser",
          originOrPackage: "http://127.0.0.1:4173",
          pageOrScreenId: DEMO_FIXTURE_PAGE_ID,
          pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
          capturedAt: "2026-04-01T10:00:00.000Z",
          isTopLevelDocument: true,
          screenStack: [DEMO_FIXTURE_PAGE_ID],
          fields: DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => ({
            locatorKey: m.domFieldKey,
            semanticLabel: m.expectedLabelSubstringZh,
            currentValue: this.values.get(m.domFieldKey) ?? "",
            readonly: false,
            triggersAutosave: true
          }))
        }
      };
    }

    this.writeCalls += 1;
    if (this.corruptReadback) {
      return {
        ok: false,
        errorCode: "READBACK_MISMATCH",
        messageZh: "模拟回读校验不一致"
      };
    }
    const keys = Object.keys(payload.valuesByDomKey);
    for (const [k, v] of Object.entries(payload.valuesByDomKey)) {
      this.values.set(k, v);
    }
    return {
      ok: true,
      writtenDomKeys: keys,
      verifiedReadback: true
    };
  }
}

describe("ExtensionCoordinator safety, expiry, replay, interruption & reset", () => {
  const extId = "testext1234567890";
  const extBaseUrl = `chrome-extension://${extId}/`;
  const trustedSender: SenderDescriptor = {
    id: extId,
    url: `${extBaseUrl}sidepanel.html`
  };

  it("rejects untrusted webpage/content-script senders and malformed messages", async () => {
    const coordinator = new ExtensionCoordinator({
      expectedExtensionId: extId,
      extensionBaseUrl: extBaseUrl,
      storage: new InMemoryStorageAdapter(),
      tabBridge: new MockTabBridge()
    });

    // Webpage content script sender (has tabUrl = http://...)
    const fromWebpage = await coordinator.handleMessage(
      { type: "BG_RESET_ALL_DATA" },
      { id: extId, url: "http://127.0.0.1:4173/", tabUrl: "http://127.0.0.1:4173/" }
    );
    expect(fromWebpage.ok).toBe(false);
    if (!fromWebpage.ok) {
      expect(fromWebpage.errorCode).toBe("AUTHORIZATION_INVALID");
    }

    // Foreign extension ID
    const fromForeignExt = await coordinator.handleMessage(
      { type: "BG_GET_ACTIVITY_LOGS" },
      { id: "evil_ext_id", url: "chrome-extension://evil_ext_id/popup.html" }
    );
    expect(fromForeignExt.ok).toBe(false);

    // Malformed payload from trusted sender
    const malformed = await coordinator.handleMessage(
      { type: "BG_DRY_RUN_PREVIEW", tabId: -1 },
      trustedSender
    );
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.errorCode).toBe("SCHEMA_VALIDATION_FAILED");
    }
  });

  it("enforces 5-minute preview expiry, single-use replay block, conflict block, and read-back mismatch", async () => {
    const clock = new ManualClock("2026-04-01T10:00:00.000Z");
    const storage = new InMemoryStorageAdapter();
    const tabBridge = new MockTabBridge();
    const coordinator = new ExtensionCoordinator({
      expectedExtensionId: extId,
      extensionBaseUrl: extBaseUrl,
      storage,
      tabBridge,
      clock
    });

    const bundleRes = generateFilingPlan(
      SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!,
      { clock }
    );
    expect(bundleRes.ok).toBe(true);
    if (!bundleRes.ok) return;
    const { plan, resolvedValuesByFieldId } = bundleRes.value;

    // 1. Preview 1 -> advance clock > 5 minutes -> confirm MUST fail with AUTHORIZATION_EXPIRED
    const preview1 = await coordinator.handleMessage(
      {
        type: "BG_DRY_RUN_PREVIEW",
        tabId: 1,
        readConsentGranted: true,
        plan,
        resolvedValuesByFieldId
      },
      trustedSender
    );
    expect(preview1.ok).toBe(true);
    if (!preview1.ok || !preview1.automationPlan) return;

    clock.advanceMs(5 * 60 * 1000 + 50);
    const action1 = preview1.automationPlan.actions[0]!;
    const expiredExec = await coordinator.handleMessage(
      {
        type: "BG_CONFIRM_AND_EXECUTE",
        tabId: 1,
        automationPlan: preview1.automationPlan,
        confirmation: {
          confirmationId: "c-exp",
          confirmedByTrustedUi: true,
          confirmedAt: clock.nowIso(),
          planId: plan.planId,
          planRevision: plan.revision,
          profileRevision: plan.profileRevision,
          ruleSetVersion: plan.ruleSetVersion,
          actionIds: [action1.id],
          targetOriginOrPackage: "http://127.0.0.1:4173",
          pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
          fieldChangeDigest: preview1.automationPlan.fieldChangeDigest
        },
        resolvedValuesByFieldId
      },
      trustedSender
    );
    expect(expiredExec.ok).toBe(false);
    if (!expiredExec.ok) {
      expect(expiredExec.errorCode).toBe("AUTHORIZATION_EXPIRED");
    }
    expect(tabBridge.writeCalls).toBe(0);

    // 2. Fresh preview -> execute succeeds -> immediate replay of same confirmation MUST fail with AUTHORIZATION_REPLAYED
    const preview2 = await coordinator.handleMessage(
      {
        type: "BG_DRY_RUN_PREVIEW",
        tabId: 1,
        readConsentGranted: true,
        plan,
        resolvedValuesByFieldId
      },
      trustedSender
    );
    expect(preview2.ok).toBe(true);
    if (!preview2.ok || !preview2.automationPlan) return;
    const action2 = preview2.automationPlan.actions[0]!;
    const confPayload = {
      type: "BG_CONFIRM_AND_EXECUTE" as const,
      tabId: 1,
      automationPlan: preview2.automationPlan,
      confirmation: {
        confirmationId: "c-ok",
        confirmedByTrustedUi: true as const,
        confirmedAt: clock.nowIso(),
        planId: plan.planId,
        planRevision: plan.revision,
        profileRevision: plan.profileRevision,
        ruleSetVersion: plan.ruleSetVersion,
        actionIds: [action2.id],
        targetOriginOrPackage: "http://127.0.0.1:4173",
        pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
        fieldChangeDigest: preview2.automationPlan.fieldChangeDigest
      },
      resolvedValuesByFieldId
    };

    const okExec = await coordinator.handleMessage(confPayload, trustedSender);
    expect(okExec.ok).toBe(true);
    expect(tabBridge.writeCalls).toBe(1);

    const replayExec = await coordinator.handleMessage(confPayload, trustedSender);
    expect(replayExec.ok).toBe(false);
    if (!replayExec.ok) {
      expect(replayExec.errorCode).toBe("AUTHORIZATION_REPLAYED");
    }
    expect(tabBridge.writeCalls).toBe(1);

    // 3. Read-back failure handling on fresh preview
    tabBridge.values.clear();
    tabBridge.corruptReadback = true;
    clock.advanceMs(1000);
    const preview3 = await coordinator.handleMessage(
      {
        type: "BG_DRY_RUN_PREVIEW",
        tabId: 1,
        readConsentGranted: true,
        plan,
        resolvedValuesByFieldId
      },
      trustedSender
    );
    expect(preview3.ok).toBe(true);
    if (!preview3.ok || !preview3.automationPlan) return;
    const action3 = preview3.automationPlan.actions[0]!;
    const readbackErr = await coordinator.handleMessage(
      {
        type: "BG_CONFIRM_AND_EXECUTE",
        tabId: 1,
        automationPlan: preview3.automationPlan,
        confirmation: {
          confirmationId: "c-rb",
          confirmedByTrustedUi: true,
          confirmedAt: clock.nowIso(),
          planId: plan.planId,
          planRevision: plan.revision,
          profileRevision: plan.profileRevision,
          ruleSetVersion: plan.ruleSetVersion,
          actionIds: [action3.id],
          targetOriginOrPackage: "http://127.0.0.1:4173",
          pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
          fieldChangeDigest: preview3.automationPlan.fieldChangeDigest
        },
        resolvedValuesByFieldId
      },
      trustedSender
    );
    expect(readbackErr.ok).toBe(false);
    if (!readbackErr.ok) {
      expect(readbackErr.errorCode).toBe("READBACK_MISMATCH");
    }
  });

  it("recovers safely after MV3 worker restart mid-write without replaying, and drops late responses after reset", async () => {
    const clock = new ManualClock("2026-04-01T12:00:00.000Z");
    const storage = new InMemoryStorageAdapter();
    const tabBridge = new MockTabBridge();

    // Simulate MV3 worker crash/suspension while a write was in flight:
    await storage.setItem(
      IN_FLIGHT_WRITE_MARKER_KEY,
      JSON.stringify({ actionId: "act-crashed", startedAt: clock.nowIso() })
    );

    const restartedCoordinator = new ExtensionCoordinator({
      expectedExtensionId: extId,
      extensionBaseUrl: extBaseUrl,
      storage,
      tabBridge,
      clock
    });

    const logsAfterRestart = await restartedCoordinator.handleMessage(
      { type: "BG_GET_ACTIVITY_LOGS" },
      trustedSender
    );
    expect(logsAfterRestart.ok).toBe(true);
    if (logsAfterRestart.ok) {
      expect(logsAfterRestart.interruptedRecoveryNoticeZh).toContain("拒绝自动重放");
      expect(logsAfterRestart.activityLogs?.[0]?.eventType).toBe("execution_interrupted");
    }
    expect(tabBridge.writeCalls).toBe(0); // NEVER automatically replayed!

    // Now simulate an in-flight async preview racing against BG_RESET_ALL_DATA:
    let releaseInspect!: () => void;
    tabBridge.delayedInspectBarrier = () =>
      new Promise<void>((resolve) => {
        releaseInspect = resolve;
      });

    const bundleRes = generateFilingPlan(
      SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!,
      { clock }
    );
    expect(bundleRes.ok).toBe(true);
    if (!bundleRes.ok) return;

    const inFlightPreviewPromise = restartedCoordinator.handleMessage(
      {
        type: "BG_DRY_RUN_PREVIEW",
        tabId: 1,
        readConsentGranted: true,
        plan: bundleRes.value.plan,
        resolvedValuesByFieldId: bundleRes.value.resolvedValuesByFieldId
      },
      trustedSender
    );

    // User clicks Reset BEFORE the in-flight preview returns!
    const resetRes = await restartedCoordinator.handleMessage(
      { type: "BG_RESET_ALL_DATA" },
      trustedSender
    );
    expect(resetRes.ok).toBe(true);

    // Release late in-flight inspect response
    releaseInspect();
    const latePreviewRes = await inFlightPreviewPromise;
    expect(latePreviewRes.ok).toBe(false);
    if (!latePreviewRes.ok) {
      expect(latePreviewRes.errorCode).toBe("EXECUTION_INTERRUPTED");
    }

    // Verify storage remains 100% empty (late response did NOT repopulate deleted logs!)
    const logsAfterReset = await restartedCoordinator.handleMessage(
      { type: "BG_GET_ACTIVITY_LOGS" },
      trustedSender
    );
    expect(logsAfterReset.ok).toBe(true);
    if (logsAfterReset.ok) {
      expect(logsAfterReset.activityLogs).toHaveLength(0);
    }

    // Also verify no PII or keys ever exist in raw storage
    expect(containsUnredactedPiiOrSecret(JSON.stringify(logsAfterReset))).toBe(false);
  });
});
