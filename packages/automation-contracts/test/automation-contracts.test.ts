import { ManualClock } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  AuthorizationGuard,
  computeFieldChangeDigest,
  deriveMandatoryRiskLevel,
  type AutomationAction,
  type ExpectedAuthorizationBinding
} from "../src/index.js";

describe("@taxbuddy/automation-contracts", () => {
  const target = {
    platform: "browser" as const,
    originOrPackage: "http://127.0.0.1:4173",
    pageOrScreenId: "demo-iit-deduction-form-v1",
    pageFingerprint: "fp-demo-v1",
    adapterVersion: "0.1.0"
  };

  const makeWriteAction = (overrides: Partial<AutomationAction> = {}): AutomationAction => ({
    id: "act-write-rent-01",
    taskId: "task-housing-rent",
    operation: "write_fields",
    riskLevel: "WRITE",
    target,
    fieldReferences: ["rent.workCity"],
    proposedChanges: [
      {
        fieldId: "rent.workCity",
        platformFieldLocatorKey: "input-work-city",
        labelZh: "主要工作城市",
        classification: "PERSONAL",
        currentValueRedacted: "",
        proposedValueRedacted: "上海市",
        hasConflict: false
      }
    ],
    triggersAutosave: false,
    redactedDescription: "填写主要工作城市：上海市",
    reason: "住房租金扣除申报字段",
    ruleReferences: ["mock-cn-housing-rent-2026"],
    expectedResult: "回读值为上海市",
    rollbackPossible: false,
    ...overrides
  });

  it("enforces policy-derived risk level even if an action mislabels write_fields or autosave as READ", () => {
    expect(deriveMandatoryRiskLevel({ operation: "write_fields", triggersAutosave: false })).toBe(
      "WRITE"
    );
    expect(deriveMandatoryRiskLevel({ operation: "preview_diff", triggersAutosave: true })).toBe(
      "WRITE"
    );
    expect(
      deriveMandatoryRiskLevel({ operation: "submit_declaration", triggersAutosave: false })
    ).toBe("SUBMIT");
  });

  it("validates single-use 5-minute bound confirmation and rejects replay, expiry, drift, or reset", async () => {
    const clock = new ManualClock("2026-03-15T10:00:00.000Z");
    const guard = new AuthorizationGuard(clock);
    const digest = await computeFieldChangeDigest([
      { fieldId: "rent.workCity", currentValue: "", proposedValue: "上海市" }
    ]);

    const binding: ExpectedAuthorizationBinding = {
      planId: "demo-plan-001",
      planRevision: 1,
      profileRevision: 1,
      ruleSetVersion: "mock-2026.1",
      targetOriginOrPackage: "http://127.0.0.1:4173",
      pageFingerprint: "fp-demo-v1",
      currentFieldChangeDigest: digest
    };

    const action = makeWriteAction({ riskLevel: "READ" }); // mislabeled as READ; policy must still require auth!
    const noAuthRes = guard.authorizeAction(action, binding, undefined);
    expect(noAuthRes.ok).toBe(false);
    if (!noAuthRes.ok) {
      expect(noAuthRes.error.code).toBe("AUTHORIZATION_INVALID");
    }

    const issued = guard.issueFromConfirmation({
      confirmationId: "conf-01",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: binding.planId,
      planRevision: binding.planRevision,
      profileRevision: binding.profileRevision,
      ruleSetVersion: binding.ruleSetVersion,
      actionIds: [action.id],
      targetOriginOrPackage: binding.targetOriginOrPackage,
      pageFingerprint: binding.pageFingerprint,
      fieldChangeDigest: digest
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    // Wrong digest rejected before consumption
    const changedDigest = await computeFieldChangeDigest([
      { fieldId: "rent.workCity", currentValue: "北京市", proposedValue: "上海市" }
    ]);
    const driftRes = guard.authorizeAction(
      action,
      { ...binding, currentFieldChangeDigest: changedDigest },
      issued.value
    );
    expect(driftRes.ok).toBe(false);

    // Wrong origin rejected
    const wrongOriginRes = guard.authorizeAction(
      action,
      { ...binding, targetOriginOrPackage: "http://127.0.0.1:9999" },
      issued.value
    );
    expect(wrongOriginRes.ok).toBe(false);
    if (!wrongOriginRes.ok) {
      expect(wrongOriginRes.error.code).toBe("PAGE_INCOMPATIBLE");
    }

    // Valid first use succeeds
    const validRes = guard.authorizeAction(action, binding, issued.value);
    expect(validRes.ok).toBe(true);

    // Replay of same authorization fails
    const replayRes = guard.authorizeAction(action, binding, issued.value);
    expect(replayRes.ok).toBe(false);
    if (!replayRes.ok) {
      expect(replayRes.error.code).toBe("AUTHORIZATION_REPLAYED");
    }

    // Expiry check after >5 minutes
    const issued2 = guard.issueFromConfirmation({
      confirmationId: "conf-02",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: binding.planId,
      planRevision: binding.planRevision,
      profileRevision: binding.profileRevision,
      ruleSetVersion: binding.ruleSetVersion,
      actionIds: [action.id],
      targetOriginOrPackage: binding.targetOriginOrPackage,
      pageFingerprint: binding.pageFingerprint,
      fieldChangeDigest: digest
    });
    expect(issued2.ok).toBe(true);
    if (!issued2.ok) return;

    clock.advanceMs(5 * 60 * 1000 + 1);
    const expiredRes = guard.authorizeAction(action, binding, issued2.value);
    expect(expiredRes.ok).toBe(false);
    if (!expiredRes.ok) {
      expect(expiredRes.error.code).toBe("AUTHORIZATION_EXPIRED");
    }

    // RevokeAll invalidates active tokens immediately
    const issued3 = guard.issueFromConfirmation({
      confirmationId: "conf-03",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: binding.planId,
      planRevision: binding.planRevision,
      profileRevision: binding.profileRevision,
      ruleSetVersion: binding.ruleSetVersion,
      actionIds: [action.id],
      targetOriginOrPackage: binding.targetOriginOrPackage,
      pageFingerprint: binding.pageFingerprint,
      fieldChangeDigest: digest
    });
    expect(issued3.ok).toBe(true);
    if (!issued3.ok) return;

    guard.revokeAll();
    const afterResetRes = guard.authorizeAction(action, binding, issued3.value);
    expect(afterResetRes.ok).toBe(false);
  });

  it("unconditionally blocks SUBMIT actions even when presented with an authorization", async () => {
    const clock = new ManualClock();
    const guard = new AuthorizationGuard(clock);
    const digest = await computeFieldChangeDigest([]);
    const binding: ExpectedAuthorizationBinding = {
      planId: "demo-plan-001",
      planRevision: 1,
      profileRevision: 1,
      ruleSetVersion: "mock-2026.1",
      targetOriginOrPackage: "http://127.0.0.1:4173",
      pageFingerprint: "fp-demo-v1",
      currentFieldChangeDigest: digest
    };
    const submitAction = makeWriteAction({
      id: "act-submit-01",
      operation: "submit_declaration",
      riskLevel: "SUBMIT"
    });
    const issued = guard.issueFromConfirmation({
      confirmationId: "conf-submit",
      confirmedByTrustedUi: true,
      confirmedAt: clock.nowIso(),
      planId: binding.planId,
      planRevision: binding.planRevision,
      profileRevision: binding.profileRevision,
      ruleSetVersion: binding.ruleSetVersion,
      actionIds: [submitAction.id],
      targetOriginOrPackage: binding.targetOriginOrPackage,
      pageFingerprint: binding.pageFingerprint,
      fieldChangeDigest: digest
    });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;

    const submitRes = guard.authorizeAction(submitAction, binding, issued.value);
    expect(submitRes.ok).toBe(false);
    if (!submitRes.ok) {
      expect(submitRes.error.code).toBe("SUBMIT_BLOCKED");
    }
  });
});
