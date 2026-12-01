import { MOCK_DATA_BANNER_ZH, PRODUCT_DISCLAIMER_ZH } from "@taxbuddy/tax-domain";
import { describe, expect, it } from "vitest";
import { validateFilingPlan, type FilingPlan } from "../src/index.js";

describe("@taxbuddy/filing-plan", () => {
  const basePlan: FilingPlan = {
    schemaVersion: "1.0",
    planId: "demo-plan-001",
    revision: 1,
    createdAt: "2026-03-15T09:00:00.000Z",
    environment: "demo",
    taxYear: 2026,
    filingStage: "annual_reconciliation",
    jurisdiction: "CN",
    profileId: "profile-demo-01",
    profileRevision: 1,
    ruleSetVersion: "mock-2026.1",
    ruleReviewStatus: "mock",
    status: "ready",
    blockingReasons: [],
    candidates: [
      {
        category: "housing_rent",
        titleZh: "住房租金专项附加扣除",
        taxYear: 2026,
        jurisdiction: "CN",
        ruleId: "mock-cn-housing-rent-2026",
        ruleSetVersion: "mock-2026.1",
        ruleReviewStatus: "mock",
        sourceIds: ["S02", "S04"],
        status: "possibly_eligible",
        reasonCode: "MOCK_RENT_CANDIDATE",
        explanationZh: "主要工作城市无自有住房且实际租房，按城市档次定额准备。",
        eligibleMonths: 12,
        allocationSummaryZh: "本人 100% 申报",
        possibleAnnualDeductionYuan: "18000.00",
        alreadyClaimedDeductionYuan: "0.00",
        unclaimedAmountToVerifyYuan: "18000.00",
        missingFacts: [],
        incompatibleCategories: ["housing_loan_interest"],
        evidenceStatus: "user_reports_available",
        isMockDetermination: true
      }
    ],
    evidenceChecklist: [],
    tasks: [
      {
        id: "task-housing-rent",
        category: "housing_rent",
        titleZh: "准备住房租金扣除申报字段",
        status: "needs_confirmation",
        dependencies: [],
        preconditionsZh: ["确认主要工作城市本人及配偶无自有住房"],
        blockingReasons: [],
        fields: [
          {
            fieldId: "rent.workCity",
            category: "housing_rent",
            labelZh: "主要工作城市",
            classification: "PERSONAL",
            profileValueRef: "employment.primaryWorkCity",
            redactedPreviewValue: "上海市",
            constraints: {
              required: true,
              valueKind: "string"
            }
          }
        ],
        evidenceItemIds: [],
        ruleReferences: ["mock-cn-housing-rent-2026"],
        sourceIds: ["S02", "S04"],
        actions: [
          {
            intentId: "intent-rent-prepare",
            intentType: "prepare_fields",
            taskId: "task-housing-rent",
            fieldIds: ["rent.workCity"],
            reasonZh: "填入住房租金主要工作城市字段"
          }
        ]
      }
    ],
    warningsZh: [MOCK_DATA_BANNER_ZH],
    disclaimersZh: [PRODUCT_DISCLAIMER_ZH]
  };

  it("validates a well-formed platform-neutral demo FilingPlan", () => {
    const res = validateFilingPlan(basePlan);
    expect(res.ok).toBe(true);
  });

  it("blocks mock or research-only plans from executing in live environment", () => {
    const res = validateFilingPlan(basePlan, { targetEnvironment: "live" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNREVIEWED_LIVE_RULE");
    }

    const researchPlan = {
      ...basePlan,
      environment: "live",
      ruleReviewStatus: "research_verified"
    };
    const res2 = validateFilingPlan(researchPlan);
    expect(res2.ok).toBe(false);
    if (!res2.ok) {
      expect(res2.error.code).toBe("UNREVIEWED_LIVE_RULE");
    }
  });

  it("rejects CSS selectors, coordinates, or script payloads smuggled into FilingPlan", () => {
    const withSelector = {
      ...basePlan,
      tasks: [
        {
          ...basePlan.tasks[0]!,
          actions: [
            {
              ...basePlan.tasks[0]!.actions[0]!,
              reasonZh: "click('#submit-btn') or tap(300,500)"
            }
          ]
        }
      ]
    };
    const res = validateFilingPlan(withSelector);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("SCHEMA_VALIDATION_FAILED");
    }
  });

  it("rejects task dependency cycles and unresolved field references", () => {
    const cyclic = {
      ...basePlan,
      tasks: [
        {
          ...basePlan.tasks[0]!,
          id: "task-a",
          dependencies: ["task-b"],
          actions: [{ ...basePlan.tasks[0]!.actions[0]!, taskId: "task-a" }]
        },
        {
          ...basePlan.tasks[0]!,
          id: "task-b",
          dependencies: ["task-a"],
          actions: [{ ...basePlan.tasks[0]!.actions[0]!, intentId: "intent-2", taskId: "task-b" }]
        }
      ]
    };
    const cycleRes = validateFilingPlan(cyclic);
    expect(cycleRes.ok).toBe(false);

    const badField = {
      ...basePlan,
      tasks: [
        {
          ...basePlan.tasks[0]!,
          actions: [
            {
              ...basePlan.tasks[0]!.actions[0]!,
              fieldIds: ["rent.nonExistentField"]
            }
          ]
        }
      ]
    };
    const badFieldRes = validateFilingPlan(badField);
    expect(badFieldRes.ok).toBe(false);
  });

  it("rejects unknown schemaVersion", () => {
    const res = validateFilingPlan({ ...basePlan, schemaVersion: "9.9" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNSUPPORTED_SCHEMA_VERSION");
    }
  });
});
