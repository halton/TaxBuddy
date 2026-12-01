import { generateFilingPlan, SYNTHETIC_DEMO_PROFILES } from "@taxbuddy/core";
import { ManualClock } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  DEMO_FIXTURE_FIELD_MAPPINGS,
  DEMO_FIXTURE_FINGERPRINT,
  DEMO_FIXTURE_PAGE_ID,
  DemoBrowserAutomationDriver,
  type DomControlSnapshot,
  type DomSurface
} from "../src/index.js";

class FakeDomSurface implements DomSurface {
  origin = "http://127.0.0.1:4173";
  topLevel = true;
  pageId: string | null = DEMO_FIXTURE_PAGE_ID;
  fingerprint: string | null = DEMO_FIXTURE_FINGERPRINT;
  autosaveEventsCount = 0;
  corruptOnWriteFieldKey: string | null = null;
  readonly values = new Map<string, string>();
  readonly labels = new Map<string, string>(
    DEMO_FIXTURE_FIELD_MAPPINGS.map((m) => [m.domFieldKey, m.expectedLabelSubstringZh])
  );

  getOrigin(): string {
    return this.origin;
  }
  isTopLevelWindow(): boolean {
    return this.topLevel;
  }
  getFixturePageId(): string | null {
    return this.pageId;
  }
  getFixtureFingerprint(): string | null {
    return this.fingerprint;
  }
  readMappedControl(domFieldKey: string): DomControlSnapshot | null {
    const labelText = this.labels.get(domFieldKey);
    if (!labelText) return null;
    const rawVal = this.values.get(domFieldKey) ?? "";
    return {
      domFieldKey,
      labelText,
      currentValue: rawVal,
      readonly: false,
      triggersAutosave: true
    };
  }
  writeMappedControl(domFieldKey: string, nextValue: string): boolean {
    this.autosaveEventsCount += 1;
    this.values.set(
      domFieldKey,
      this.corruptOnWriteFieldKey === domFieldKey ? "CORRUPTED_BY_PAGE_SCRIPT" : nextValue
    );
    return true;
  }
}

describe("@taxbuddy/browser-driver", () => {
  it("performs zero-side-effect dry-run, requires confirmation, writes, and verifies read-back", async () => {
    const clock = new ManualClock("2026-04-01T10:00:00.000Z");
    const surface = new FakeDomSurface();
    const driver = new DemoBrowserAutomationDriver({ surface, clock });

    const generated = generateFilingPlan(
      SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!,
      { clock }
    );
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;

    const autoPlanRes = await driver.plan(
      generated.value.plan,
      generated.value.resolvedValuesByFieldId
    );
    expect(autoPlanRes.ok).toBe(true);
    expect(surface.autosaveEventsCount).toBe(0); // Dry-run MUST NOT fire autosave!
    if (!autoPlanRes.ok) return;

    const action = autoPlanRes.value.actions[0]!;
    expect(action).toBeDefined();

    // Unconfirmed write MUST fail closed
    const unauthRes = await driver.execute(action, undefined);
    expect(unauthRes.ok).toBe(false);
    expect(surface.autosaveEventsCount).toBe(0);

    // Issue bound confirmation
    const authRes = driver.getAuthorizationGuard().issueFromConfirmation({
      confirmationId: "conf-browser-01",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: generated.value.plan.planId,
      planRevision: generated.value.plan.revision,
      profileRevision: generated.value.plan.profileRevision,
      ruleSetVersion: generated.value.plan.ruleSetVersion,
      actionIds: [action.id],
      targetOriginOrPackage: surface.origin,
      pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
      fieldChangeDigest: autoPlanRes.value.fieldChangeDigest
    });
    expect(authRes.ok).toBe(true);
    if (!authRes.ok) return;

    const execRes = await driver.execute(action, authRes.value);
    expect(execRes.ok).toBe(true);
    expect(surface.values.get("rent-work-city")).toBe("上海市");
    expect(surface.values.get("bonus-tax-election")).toBe("separate");
    expect(surface.autosaveEventsCount).toBeGreaterThan(0);

    const evidenceRes = await driver.captureEvidence();
    expect(evidenceRes.ok).toBe(true);
    if (evidenceRes.ok) {
      expect(evidenceRes.value.verificationPassed).toBe(true);
    }
  });

  it("fails closed on unknown origin, cross-frame, conflicting field value, or read-back mismatch", async () => {
    const clock = new ManualClock("2026-04-01T10:00:00.000Z");
    const surface = new FakeDomSurface();
    const driver = new DemoBrowserAutomationDriver({ surface, clock });

    surface.origin = "https://etax.chinatax.gov.cn";
    expect((await driver.connect()).ok).toBe(false);

    surface.origin = "http://127.0.0.1:4173";
    surface.topLevel = false;
    expect((await driver.connect()).ok).toBe(false);

    surface.topLevel = true;
    surface.values.set("rent-work-city", "北京市"); // Pre-existing conflicting value!

    const generated = generateFilingPlan(
      SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!,
      { clock }
    );
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;

    const autoPlanRes = await driver.plan(
      generated.value.plan,
      generated.value.resolvedValuesByFieldId
    );
    expect(autoPlanRes.ok).toBe(true);
    if (!autoPlanRes.ok) return;
    expect(autoPlanRes.value.hasConflicts).toBe(true);

    const action = autoPlanRes.value.actions[0]!;
    const authRes = driver.getAuthorizationGuard().issueFromConfirmation({
      confirmationId: "conf-conflict",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: generated.value.plan.planId,
      planRevision: generated.value.plan.revision,
      profileRevision: generated.value.plan.profileRevision,
      ruleSetVersion: generated.value.plan.ruleSetVersion,
      actionIds: [action.id],
      targetOriginOrPackage: surface.origin,
      pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
      fieldChangeDigest: autoPlanRes.value.fieldChangeDigest
    });
    expect(authRes.ok).toBe(true);
    if (!authRes.ok) return;

    // Default conflict policy stops before writing
    const conflictExec = await driver.execute(action, authRes.value);
    expect(conflictExec.ok).toBe(false);
    if (!conflictExec.ok) {
      expect(conflictExec.error.code).toBe("FIELD_CONFLICT");
    }

    // Clear conflict, re-plan, then tamper read-back to verify READBACK_MISMATCH stop!
    surface.values.clear();
    const cleanPlan = await driver.plan(
      generated.value.plan,
      generated.value.resolvedValuesByFieldId
    );
    expect(cleanPlan.ok).toBe(true);
    if (!cleanPlan.ok) return;

    const cleanAction = cleanPlan.value.actions[0]!;
    const authRes2 = driver.getAuthorizationGuard().issueFromConfirmation({
      confirmationId: "conf-tamper",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: generated.value.plan.planId,
      planRevision: generated.value.plan.revision,
      profileRevision: generated.value.plan.profileRevision,
      ruleSetVersion: generated.value.plan.ruleSetVersion,
      actionIds: [cleanAction.id],
      targetOriginOrPackage: surface.origin,
      pageFingerprint: DEMO_FIXTURE_FINGERPRINT,
      fieldChangeDigest: cleanPlan.value.fieldChangeDigest
    });
    expect(authRes2.ok).toBe(true);
    if (!authRes2.ok) return;

    surface.corruptOnWriteFieldKey = "rent-work-city";
    const mismatchExec = await driver.execute(cleanAction, authRes2.value);
    expect(mismatchExec.ok).toBe(false);
    if (!mismatchExec.ok) {
      expect(mismatchExec.error.code).toBe("READBACK_MISMATCH");
    }
  });
});
