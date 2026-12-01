import {
  DEMO_FIXTURE_FIELD_MAPPINGS,
  DEMO_FIXTURE_FINGERPRINT,
  DEMO_FIXTURE_PAGE_ID,
  DemoBrowserAutomationDriver,
  type DomControlSnapshot,
  type DomSurface
} from "@taxbuddy/browser-driver";
import { generateFilingPlan, SYNTHETIC_DEMO_PROFILES } from "@taxbuddy/core";
import { ManualClock } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  MOCK_MOBILE_APP_PACKAGE,
  MOCK_MOBILE_FINGERPRINT,
  MockMobileAutomationDriver
} from "../src/index.js";

class MemoryBrowserSurface implements DomSurface {
  readonly values = new Map<string, string>();
  getOrigin() {
    return "http://127.0.0.1:4173";
  }
  isTopLevelWindow() {
    return true;
  }
  getFixturePageId() {
    return DEMO_FIXTURE_PAGE_ID;
  }
  getFixtureFingerprint() {
    return DEMO_FIXTURE_FINGERPRINT;
  }
  readMappedControl(domFieldKey: string): DomControlSnapshot | null {
    const m = DEMO_FIXTURE_FIELD_MAPPINGS.find((item) => item.domFieldKey === domFieldKey);
    if (!m) return null;
    return {
      domFieldKey,
      labelText: m.expectedLabelSubstringZh,
      currentValue: this.values.get(domFieldKey) ?? "",
      readonly: false,
      triggersAutosave: false
    };
  }
  writeMappedControl(domFieldKey: string, nextValue: string): boolean {
    this.values.set(domFieldKey, nextValue);
    return true;
  }
}

describe("Cross-platform FilingPlan portability (Browser + Mock Mobile)", () => {
  it("drives both DemoBrowserAutomationDriver and MockMobileAutomationDriver from the exact same FilingPlan", async () => {
    const clock = new ManualClock("2026-04-05T09:00:00.000Z");
    const coreRes = generateFilingPlan(SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!, {
      clock
    });
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;

    const { plan, resolvedValuesByFieldId } = coreRes.value;

    // 1. Browser driver consumes the canonical FilingPlan
    const browserSurface = new MemoryBrowserSurface();
    const browserDriver = new DemoBrowserAutomationDriver({ surface: browserSurface, clock });
    const browserPlanRes = await browserDriver.plan(plan, resolvedValuesByFieldId);
    expect(browserPlanRes.ok).toBe(true);
    if (!browserPlanRes.ok) return;

    const browserAction = browserPlanRes.value.actions[0]!;
    const browserAuth = browserDriver.getAuthorizationGuard().issueFromConfirmation({
      confirmationId: "conf-b-1",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: plan.planId,
      planRevision: plan.revision,
      profileRevision: plan.profileRevision,
      ruleSetVersion: plan.ruleSetVersion,
      actionIds: [browserAction.id],
      targetOriginOrPackage: "http://127.0.0.1:4173",
      pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
      fieldChangeDigest: browserPlanRes.value.fieldChangeDigest
    });
    expect(browserAuth.ok).toBe(true);
    if (!browserAuth.ok) return;
    const browserExec = await browserDriver.execute(browserAction, browserAuth.value);
    expect(browserExec.ok).toBe(true);

    // 2. Mobile mock driver consumes THE EXACT SAME FilingPlan without changing Core!
    const mobileDriver = new MockMobileAutomationDriver({ clock });
    expect((await mobileDriver.connect()).ok).toBe(true);

    const mobilePlanRes = await mobileDriver.plan(plan, resolvedValuesByFieldId);
    expect(mobilePlanRes.ok).toBe(true);
    if (!mobilePlanRes.ok) return;

    expect(mobilePlanRes.value.fieldChangeDigest).toBe(browserPlanRes.value.fieldChangeDigest);
    const mobileAction = mobilePlanRes.value.actions[0]!;
    expect(mobileAction.fieldReferences).toEqual(browserAction.fieldReferences);

    const mobileAuth = mobileDriver.getAuthorizationGuard().issueFromConfirmation({
      confirmationId: "conf-m-1",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: plan.planId,
      planRevision: plan.revision,
      profileRevision: plan.profileRevision,
      ruleSetVersion: plan.ruleSetVersion,
      actionIds: [mobileAction.id],
      targetOriginOrPackage: MOCK_MOBILE_APP_PACKAGE,
      pageFingerprint: MOCK_MOBILE_FINGERPRINT,
      fieldChangeDigest: mobilePlanRes.value.fieldChangeDigest
    });
    expect(mobileAuth.ok).toBe(true);
    if (!mobileAuth.ok) return;

    const mobileExec = await mobileDriver.execute(mobileAction, mobileAuth.value);
    expect(mobileExec.ok).toBe(true);
    expect(mobileDriver.getFieldValueByAccessibilityId("a11y.rent.work_city")).toBe("上海市");
    expect(mobileDriver.getFieldValueByAccessibilityId("a11y.bonus.election")).toBe("separate");
  });

  it("fails closed on simulated incoming phone call interruption and unsupported read-only capability", async () => {
    const clock = new ManualClock("2026-04-05T09:00:00.000Z");
    const coreRes = generateFilingPlan(SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!, {
      clock
    });
    expect(coreRes.ok).toBe(true);
    if (!coreRes.ok) return;

    const readOnlyMobile = new MockMobileAutomationDriver({ clock, supportsWrite: false });
    await readOnlyMobile.connect();
    const roPlan = await readOnlyMobile.plan(
      coreRes.value.plan,
      coreRes.value.resolvedValuesByFieldId
    );
    expect(roPlan.ok).toBe(false);
    if (!roPlan.ok) {
      expect(roPlan.error.code).toBe("UNSUPPORTED_CAPABILITY");
    }

    const driver = new MockMobileAutomationDriver({ clock });
    await driver.connect();
    const mPlan = await driver.plan(coreRes.value.plan, coreRes.value.resolvedValuesByFieldId);
    expect(mPlan.ok).toBe(true);
    if (!mPlan.ok) return;

    const action = mPlan.value.actions[0]!;
    const auth = driver.getAuthorizationGuard().issueFromConfirmation({
      confirmationId: "conf-call",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: coreRes.value.plan.planId,
      planRevision: coreRes.value.plan.revision,
      profileRevision: coreRes.value.plan.profileRevision,
      ruleSetVersion: coreRes.value.plan.ruleSetVersion,
      actionIds: [action.id],
      targetOriginOrPackage: MOCK_MOBILE_APP_PACKAGE,
      pageFingerprint: MOCK_MOBILE_FINGERPRINT,
      fieldChangeDigest: mPlan.value.fieldChangeDigest
    });
    expect(auth.ok).toBe(true);
    if (!auth.ok) return;

    // Simulate incoming phone call before execution -> MUST stop with EXECUTION_INTERRUPTED!
    driver.simulateExternalInterruption("incoming_call");
    const interruptedRes = await driver.execute(action, auth.value);
    expect(interruptedRes.ok).toBe(false);
    if (!interruptedRes.ok) {
      expect(interruptedRes.error.code).toBe("EXECUTION_INTERRUPTED");
    }
  });
});
