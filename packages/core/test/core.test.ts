import { ManualClock } from "@taxbuddy/shared";
import { skippedFact, unknownFact } from "@taxbuddy/tax-domain";
import { describe, expect, it } from "vitest";
import {
  exportRedactedPreparationSummary,
  generateFilingPlan,
  ProactiveQuestionnaireSession,
  SYNTHETIC_DEMO_PROFILES
} from "../src/index.js";

describe("@taxbuddy/core", () => {
  it("runs grouped screening questions, turns unknown/skip into blocked tasks, and generates a valid FilingPlan", () => {
    const clock = new ManualClock("2026-03-20T09:00:00.000Z");
    const initial = {
      ...SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!,
      household: {
        maritalStatus: "single" as const,
        children: [],
        medicalRecords: []
      },
      person: {
        displayLabel: "王测试",
        residentStatus: "resident" as const
      },
      employment: {},
      alreadyClaimed: [],
      answers: [],
      evidence: []
    };

    const session = new ProactiveQuestionnaireSession(initial, clock);
    const step1 = session.getNextStep();
    expect(step1).not.toBeNull();
    expect(step1!.questions.length).toBeLessThanOrEqual(3);

    // Answer unknown to housing_rent -> must produce a blocked task, never an executable write task
    const rentRes = session.recordScreeningAnswer("q-housing-rent", unknownFact());
    expect(rentRes.followUpFields).toHaveLength(0);

    // Answer skipped to personal_pension -> also blocked
    session.recordScreeningAnswer("q-personal-pension", skippedFact());

    const blockedBundle = generateFilingPlan(session.getProfile(), { clock });
    expect(blockedBundle.ok).toBe(true);
    if (!blockedBundle.ok) return;

    expect(blockedBundle.value.plan.status).toBe("blocked");
    expect(
      blockedBundle.value.plan.tasks.every((t) => t.status === "blocked" && t.actions.length === 0)
    ).toBe(true);

    // Now test rich synthetic fixture -> produces ready/confirmable FilingPlan & 5-part redacted Markdown
    const readyBundle = generateFilingPlan(
      SYNTHETIC_DEMO_PROFILES.shanghaiRenterWithChildAndParent!,
      { clock }
    );
    expect(readyBundle.ok).toBe(true);
    if (!readyBundle.ok) return;

    const { plan, resolvedValuesByFieldId } = readyBundle.value;
    expect(plan.status).toBe("ready");
    expect(plan.tasks.some((t) => t.category === "housing_rent" && t.actions.length === 1)).toBe(
      true
    );
    expect(resolvedValuesByFieldId["housing_rent.workCity"]).toBe("上海市");

    const exported = exportRedactedPreparationSummary(plan);
    expect(exported).toContain("## 1. 范围与假设");
    expect(exported).toContain("## 2. 扣除机会排查表");
    expect(exported).toContain("## 3. 奖金与合法计税方案比较");
    expect(exported).toContain("## 4. 证明材料与取得渠道清单");
    expect(exported).toContain("## 5. 行动清单与预填字段摘要");
    expect(exported).toContain("模拟数据，仅用于功能演示，不可用于实际税务申报。");
  });
});
