import {
  validateFilingPlan,
  type BlockingReasonCode,
  type FilingField,
  type FilingPlan,
  type FilingTask
} from "@taxbuddy/filing-plan";
import { maskValueByClassification, scrubFreeTextPii } from "@taxbuddy/privacy";
import {
  compareAnnualBonusFromProfile,
  evaluateTaxProfile,
  MOCK_RULESET_2026,
  POLICY_RESEARCH_CHECKED_AT,
  PROACTIVE_SCREENING_QUESTIONS
} from "@taxbuddy/rule-engine";
import { SystemClock, type Clock, type Result } from "@taxbuddy/shared";
import {
  knownFact,
  MOCK_DATA_BANNER_EN,
  MOCK_DATA_BANNER_ZH,
  PRODUCT_DISCLAIMER_ZH,
  unknownFact,
  unwrapKnownFact,
  type BonusComparisonResult,
  type DeductionCategory,
  type DeductionScreeningQuestion,
  type FactValue,
  type RuleSet,
  type TaxAnswer,
  type TaxProfile
} from "@taxbuddy/tax-domain";

export interface QuestionnaireStep {
  readonly groupIndex: number;
  readonly totalGroups: number;
  readonly questions: readonly DeductionScreeningQuestion[];
  readonly activeFollowUpFieldsByCategory: Readonly<Record<string, readonly string[]>>;
}

export class ProactiveQuestionnaireSession {
  private profile: TaxProfile;
  private readonly clock: Clock;

  constructor(initialProfile: TaxProfile, clock: Clock = new SystemClock()) {
    this.profile = structuredClone(initialProfile);
    this.clock = clock;
  }

  getProfile(): TaxProfile {
    return structuredClone(this.profile);
  }

  getNextStep(): QuestionnaireStep | null {
    const answeredIds = new Set(this.profile.answers.map((ans) => ans.questionId));
    const unanswered = PROACTIVE_SCREENING_QUESTIONS.filter((q) => !answeredIds.has(q.questionId));
    const totalGroups = Math.max(...PROACTIVE_SCREENING_QUESTIONS.map((q) => q.groupIndex));

    if (unanswered.length === 0) {
      return null;
    }

    const nextGroupIndex = Math.min(...unanswered.map((q) => q.groupIndex));
    const questions = unanswered.filter((q) => q.groupIndex === nextGroupIndex).slice(0, 3);
    return {
      groupIndex: nextGroupIndex,
      totalGroups,
      questions,
      activeFollowUpFieldsByCategory: this.getActiveFollowUps()
    };
  }

  recordScreeningAnswer(
    questionId: string,
    answer: FactValue<boolean>
  ): { readonly followUpFields: readonly string[]; readonly profileRevision: number } {
    const question = PROACTIVE_SCREENING_QUESTIONS.find((item) => item.questionId === questionId);
    if (!question) {
      throw new Error(`Unknown screening questionId: ${questionId}`);
    }

    const nextAnswers: TaxAnswer[] = [
      ...this.profile.answers.filter((a) => a.questionId !== questionId),
      {
        questionId,
        category: question.category,
        classification: "PERSONAL",
        answer,
        answeredAt: this.clock.nowIso()
      }
    ];

    this.profile = {
      ...this.profile,
      revision: this.profile.revision + 1,
      answers: nextAnswers,
      updatedAt: this.clock.nowIso()
    };

    this.applyCategoryScreeningFlag(question.category, answer);

    const followUpFields =
      answer.state === "known" && answer.value === true ? question.followUpFields : [];
    return {
      followUpFields,
      profileRevision: this.profile.revision
    };
  }

  updateProfile(updater: (current: TaxProfile) => TaxProfile): TaxProfile {
    const updated = updater(structuredClone(this.profile));
    this.profile = {
      ...updated,
      revision: this.profile.revision + 1,
      updatedAt: this.clock.nowIso()
    };
    return this.getProfile();
  }

  private getActiveFollowUps(): Record<string, readonly string[]> {
    const out: Record<string, readonly string[]> = {};
    for (const ans of this.profile.answers) {
      if (ans.category && ans.answer.state === "known" && ans.answer.value === true) {
        const q = PROACTIVE_SCREENING_QUESTIONS.find((item) => item.questionId === ans.questionId);
        if (q) {
          out[ans.category] = q.followUpFields;
        }
      }
    }
    return out;
  }

  private applyCategoryScreeningFlag(
    category: DeductionCategory,
    answer: FactValue<boolean>
  ): void {
    const household = this.profile.household ?? {
      maritalStatus: "unknown",
      children: [],
      medicalRecords: []
    };

    if (category === "housing_rent") {
      this.profile.household = { ...household, rentsInPrimaryWorkCity: answer };
    } else if (category === "housing_loan_interest") {
      this.profile.household = { ...household, hasFirstHomeLoanInterest: answer };
    } else if (category === "elderly_support") {
      this.profile.household = { ...household, hasQualifyingElderlyParentOver60: answer };
    } else if (category === "continuing_education") {
      this.profile.person = { ...this.profile.person, hasAcademicContinuingEducation: answer };
    } else if (category === "personal_pension" && answer.state !== "known") {
      this.profile.person = {
        ...this.profile.person,
        personalPensionContributionYuan:
          answer.state === "unknown" ? unknownFact() : { state: "skipped" }
      };
    } else if (category === "tax_health_insurance") {
      this.profile.person = { ...this.profile.person, hasTaxHealthInsuranceCode: answer };
    } else if (category === "public_donation") {
      this.profile.person = { ...this.profile.person, hasQualifiedDonationReceipt: answer };
    }
  }
}

export interface BuildFieldsOutput {
  readonly fields: FilingField[];
  readonly resolvedValues: Record<string, string>;
}

function buildCategoryFields(profile: TaxProfile, category: DeductionCategory): BuildFieldsOutput {
  const fields: FilingField[] = [];
  const resolvedValues: Record<string, string> = {};

  const addField = (
    fieldId: string,
    labelZh: string,
    classification: FilingField["classification"],
    profileValueRef: string,
    rawVal: string,
    valueKind: FilingField["constraints"]["valueKind"]
  ) => {
    fields.push({
      fieldId,
      category,
      labelZh,
      classification,
      profileValueRef,
      redactedPreviewValue: maskValueByClassification(rawVal, classification) || "待填写",
      constraints: { required: true, valueKind }
    });
    resolvedValues[fieldId] = rawVal;
  };

  if (category === "housing_rent") {
    const city = unwrapKnownFact(profile.employment?.primaryWorkCity) ?? "";
    const tier = profile.household?.rentCityTier ?? "unknown";
    const months = String(unwrapKnownFact(profile.household?.rentEligibleMonths) ?? 12);
    addField(
      "housing_rent.workCity",
      "主要工作城市",
      "PERSONAL",
      "employment.primaryWorkCity",
      city,
      "string"
    );
    addField(
      "housing_rent.cityTier",
      "住房租金城市档次",
      "PERSONAL",
      "household.rentCityTier",
      tier,
      "enum"
    );
    addField(
      "housing_rent.eligibleMonths",
      "本年实际租赁月数",
      "PERSONAL",
      "household.rentEligibleMonths",
      months,
      "integer"
    );
  } else if (category === "housing_loan_interest") {
    const months = String(unwrapKnownFact(profile.household?.housingLoanEligibleMonths) ?? 12);
    addField(
      "housing_loan.eligibleMonths",
      "本年首套房贷还息月数",
      "PERSONAL",
      "household.housingLoanEligibleMonths",
      months,
      "integer"
    );
  } else if (category === "elderly_support") {
    const onlyChild = unwrapKnownFact(profile.person.onlyChild);
    const mode = onlyChild
      ? "sole_child"
      : (profile.household?.elderlySiblingAllocationMode ?? "equal_split");
    const monthly = onlyChild
      ? "3000.00"
      : (unwrapKnownFact(profile.household?.elderlyMonthlyShareYuan) ?? "1500.00");
    addField(
      "elderly_support.allocationMode",
      "赡养分摊方式",
      "PERSONAL",
      "household.elderlySiblingAllocationMode",
      mode,
      "enum"
    );
    addField(
      "elderly_support.monthlyAmountYuan",
      "月扣除标准（元）",
      "PERSONAL",
      "household.elderlyMonthlyShareYuan",
      monthly,
      "decimal_yuan"
    );
  } else if (category === "child_education" || category === "infant_care") {
    const firstChild = profile.household?.children[0];
    const birthYm = firstChild?.birthYearMonth ?? `${profile.taxYear}-01`;
    const split = firstChild?.parentalSplit ?? "full_100";
    addField(
      `${category}.childBirthYearMonth`,
      "子女出生年月",
      "SENSITIVE",
      "household.children.0.birthYearMonth",
      birthYm,
      "year_month"
    );
    addField(
      `${category}.parentalSplit`,
      "父母扣除分配比例",
      "PERSONAL",
      "household.children.0.parentalSplit",
      split,
      "enum"
    );
  } else if (category === "continuing_education") {
    const months = String(unwrapKnownFact(profile.person.academicContinuingEduMonths) ?? 0);
    const hasCert = String(unwrapKnownFact(profile.person.hasVocationalCertificateInYear) ?? false);
    addField(
      "continuing_edu.academicMonths",
      "境内学历继续教育在读月数",
      "PERSONAL",
      "person.academicContinuingEduMonths",
      months,
      "integer"
    );
    addField(
      "continuing_edu.hasCatalogCert",
      "本年取得目录内职业资格证书",
      "PERSONAL",
      "person.hasVocationalCertificateInYear",
      hasCert,
      "boolean"
    );
  } else if (category === "serious_illness_medical") {
    const oop =
      unwrapKnownFact(profile.household?.medicalRecords[0]?.eligibleCatalogOutOfPocketYuan) ??
      "0.00";
    addField(
      "serious_illness.catalogOutOfPocketYuan",
      "医保目录内个人自付金额（元）",
      "HIGHLY_SENSITIVE",
      "household.medicalRecords.0.eligibleCatalogOutOfPocketYuan",
      oop,
      "decimal_yuan"
    );
  } else if (category === "personal_pension") {
    const amount = unwrapKnownFact(profile.person.personalPensionContributionYuan) ?? "0.00";
    addField(
      "personal_pension.contributionYuan",
      "个人养老金年度实缴金额（元）",
      "SENSITIVE",
      "person.personalPensionContributionYuan",
      amount,
      "decimal_yuan"
    );
  } else if (category === "tax_health_insurance") {
    const amount = unwrapKnownFact(profile.person.taxHealthInsurancePaidYuan) ?? "0.00";
    addField(
      "tax_health_ins.paidYuan",
      "税优健康险年度保费（元）",
      "SENSITIVE",
      "person.taxHealthInsurancePaidYuan",
      amount,
      "decimal_yuan"
    );
  }

  return { fields, resolvedValues };
}

export interface GenerateFilingPlanOptions {
  readonly planId?: string;
  readonly planRevision?: number;
  readonly ruleSet?: RuleSet;
  readonly clock?: Clock;
  readonly bonusComparison?: BonusComparisonResult;
}

export interface GeneratedPlanBundle {
  readonly plan: FilingPlan;
  readonly resolvedValuesByFieldId: Record<string, string>;
}

export function generateFilingPlan(
  profile: TaxProfile,
  options: GenerateFilingPlanOptions = {}
): Result<GeneratedPlanBundle> {
  const clock = options.clock ?? new SystemClock();
  const ruleSet = options.ruleSet ?? MOCK_RULESET_2026;
  const evalOut = evaluateTaxProfile(profile, ruleSet);
  const effectiveBonusComparison =
    options.bonusComparison ?? compareAnnualBonusFromProfile(profile, evalOut.candidates);

  const tasks: FilingTask[] = [];
  const resolvedValuesByFieldId: Record<string, string> = {};
  const globalBlocking = new Set<BlockingReasonCode>();

  if (profile.person.residentStatus === "nonresident") {
    globalBlocking.add("nonresident_unsupported");
  }

  for (const candidate of evalOut.candidates) {
    if (candidate.status === "not_eligible" || candidate.category === "payroll_deductions") {
      continue;
    }

    const evItems = evalOut.evidenceChecklist
      .filter((ev) => ev.category === candidate.category)
      .map((ev) => ev.requirementId);

    const taskBlocking: BlockingReasonCode[] = [];
    if (candidate.reasonCode === "UNSUPPORTED_TAX_YEAR") {
      taskBlocking.push("unsupported_tax_year");
    } else if (candidate.reasonCode === "MUTUALLY_EXCLUSIVE_LOAN_AND_RENT") {
      taskBlocking.push("mutually_exclusive_conflict");
    } else if (candidate.status === "insufficient_information") {
      taskBlocking.push("missing_information");
    } else if (candidate.status === "requires_professional_review") {
      taskBlocking.push("requires_professional_review");
    }

    if (candidate.evidenceStatus === "mismatch") {
      taskBlocking.push("evidence_mismatch");
    }

    const { fields, resolvedValues } = buildCategoryFields(profile, candidate.category);
    const isTaskBlocked = taskBlocking.length > 0 || fields.length === 0;
    if (isTaskBlocked && taskBlocking.length === 0) {
      taskBlocking.push("requires_professional_review");
    }

    const taskId = `task-${candidate.category}`;
    if (!isTaskBlocked) {
      Object.assign(resolvedValuesByFieldId, resolvedValues);
    }

    tasks.push({
      id: taskId,
      category: candidate.category,
      titleZh: `准备${candidate.titleZh}申报字段`,
      status: isTaskBlocked ? "blocked" : "needs_confirmation",
      dependencies: [],
      preconditionsZh: [`适用税年：${profile.taxYear}`, candidate.allocationSummaryZh],
      blockingReasons: taskBlocking,
      fields: isTaskBlocked ? [] : fields,
      evidenceItemIds: evItems,
      ruleReferences: [candidate.ruleId],
      sourceIds: [...candidate.sourceIds],
      actions: isTaskBlocked
        ? []
        : [
            {
              intentId: `intent-${candidate.category}-prepare`,
              intentType: "prepare_fields",
              taskId,
              fieldIds: fields.map((f) => f.fieldId),
              reasonZh: `根据模拟规则评估结果准备${candidate.titleZh}字段`
            }
          ]
    });
  }

  if (effectiveBonusComparison) {
    if (effectiveBonusComparison.comparisonStatus === "compared") {
      const election =
        effectiveBonusComparison.lowerTaxOption === "equal"
          ? "merged"
          : effectiveBonusComparison.lowerTaxOption;
      const fieldId = "annual_bonus.taxElection";
      resolvedValuesByFieldId[fieldId] = election;
      tasks.push({
        id: "task-annual_bonus",
        category: "annual_bonus",
        titleZh: "选择全年一次性奖金计税方式",
        status: "needs_confirmation",
        dependencies: [],
        preconditionsZh: ["本税年仅可使用一次全年一次性奖金单独计税"],
        blockingReasons: [],
        fields: [
          {
            fieldId,
            category: "annual_bonus",
            labelZh: "全年一次性奖金计税方式",
            classification: "PERSONAL",
            profileValueRef: "bonusComparison.lowerTaxOption",
            redactedPreviewValue: election === "separate" ? "单独计税" : "并入综合所得计税",
            constraints: {
              required: true,
              valueKind: "enum",
              allowedValues: ["separate", "merged"]
            }
          }
        ],
        evidenceItemIds: ["ev-annual-bonus"],
        ruleReferences: ["mock-cn-annual-bonus-2026"],
        sourceIds: [...effectiveBonusComparison.sourceIds],
        actions: [
          {
            intentId: "intent-annual_bonus-prepare",
            intentType: "prepare_fields",
            taskId: "task-annual_bonus",
            fieldIds: [fieldId],
            reasonZh: "按测算总税额较低的合法计税方案准备选择项"
          }
        ]
      });
    } else {
      tasks.push({
        id: "task-annual_bonus",
        category: "annual_bonus",
        titleZh: "核实全年一次性奖金计税前置条件",
        status: "blocked",
        dependencies: [],
        preconditionsZh: [effectiveBonusComparison.explanationZh],
        blockingReasons: [
          effectiveBonusComparison.comparisonStatus === "insufficient_information"
            ? "missing_information"
            : "requires_professional_review"
        ],
        fields: [],
        evidenceItemIds: ["ev-annual-bonus"],
        ruleReferences: ["mock-cn-annual-bonus-2026"],
        sourceIds: [...effectiveBonusComparison.sourceIds],
        actions: []
      });
    }
  }

  const hasExecutableTask = tasks.some(
    (t) => t.status === "needs_confirmation" || t.status === "ready"
  );
  if (!hasExecutableTask && tasks.length > 0 && globalBlocking.size === 0) {
    for (const t of tasks) {
      for (const reason of t.blockingReasons) {
        globalBlocking.add(reason);
      }
    }
  }

  const candidatePlan: FilingPlan = {
    schemaVersion: "1.0",
    planId: options.planId ?? `plan-${profile.profileId}-r${profile.revision}`,
    revision: options.planRevision ?? 1,
    createdAt: clock.nowIso(),
    environment: "demo",
    taxYear: profile.taxYear,
    filingStage: profile.filingStage,
    jurisdiction: "CN",
    profileId: profile.profileId,
    profileRevision: profile.revision,
    ruleSetVersion: ruleSet.ruleSetVersion,
    ruleReviewStatus: ruleSet.reviewStatus,
    status: hasExecutableTask && globalBlocking.size === 0 ? "ready" : "blocked",
    blockingReasons: hasExecutableTask ? [] : Array.from(globalBlocking),
    candidates: evalOut.candidates,
    evidenceChecklist: evalOut.evidenceChecklist,
    bonusComparison: effectiveBonusComparison,
    tasks,
    warningsZh: [MOCK_DATA_BANNER_ZH, MOCK_DATA_BANNER_EN, ...evalOut.globalLimitationsZh],
    disclaimersZh: [
      PRODUCT_DISCLAIMER_ZH,
      "扣除额降低的是应纳税所得额，不等于等额退税；专项附加扣除当年未扣完不可结转以后年度。"
    ]
  };

  const validated = validateFilingPlan(candidatePlan, { targetEnvironment: "demo" });
  if (!validated.ok) {
    return validated;
  }

  return {
    ok: true,
    value: {
      plan: validated.value,
      resolvedValuesByFieldId
    }
  };
}

export function exportRedactedPreparationSummary(
  plan: FilingPlan,
  options: {
    includePersonalValues?: boolean;
    resolvedValuesByFieldId?: Record<string, string>;
  } = {}
): string {
  const lines: string[] = [
    `# TaxBuddy · 抵税准备摘要（${plan.taxYear} 所得年度）`,
    `> ${MOCK_DATA_BANNER_ZH}`,
    `> ${MOCK_DATA_BANNER_EN}`,
    "",
    "## 1. 范围与假设",
    `- 所得年度：${plan.taxYear}｜办理阶段：${plan.filingStage}｜规则集版本：${plan.ruleSetVersion}（${plan.ruleReviewStatus}）`,
    `- 政策来源核对日期：${POLICY_RESEARCH_CHECKED_AT}｜环境：${plan.environment}`,
    "",
    "## 2. 扣除机会排查表",
    "| 项目 | 初步状态 | 月份/分摊 | 潜在年度扣除额 | 已享受额 | 待核对差额 | 仍缺信息 | 来源 ID |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |"
  ];

  for (const c of plan.candidates) {
    lines.push(
      `| ${c.titleZh} | ${c.status} | ${c.eligibleMonths}个月 / ${c.allocationSummaryZh} | ${c.possibleAnnualDeductionYuan} | ${c.alreadyClaimedDeductionYuan ?? "待确认"} | ${c.unclaimedAmountToVerifyYuan ?? "待确认"} | ${c.missingFacts.join(", ") || "无"} | ${c.sourceIds.join(", ")} |`
    );
  }

  lines.push("", "## 3. 奖金与合法计税方案比较");
  if (!plan.bonusComparison) {
    lines.push("- 未提供全年一次性奖金比较输入。");
  } else if (plan.bonusComparison.comparisonStatus === "compared") {
    const bc = plan.bonusComparison;
    lines.push(
      `- 单独计税全年总税额：${bc.separateScenario.totalAnnualTaxYuan} 元｜并入综合所得全年总税额：${bc.mergedScenario.totalAnnualTaxYuan} 元`,
      `- 较低税负方案：${bc.lowerTaxOption}（差额 ${bc.differenceYuan} 元）`
    );
  } else {
    lines.push(
      `- 暂不可比较（${plan.bonusComparison.reasonCode}）：${plan.bonusComparison.explanationZh}`
    );
  }

  lines.push(
    "",
    "## 4. 证明材料与取得渠道清单",
    "| 项目 | 材料/字段 | 取得渠道 | 接收方或留存位置 | 状态 | 下一步 |",
    "| --- | --- | --- | --- | --- | --- |"
  );
  for (const ev of plan.evidenceChecklist) {
    lines.push(
      `| ${ev.category} | ${ev.titleZh} | ${ev.acquisitionChannelZh} | ${ev.recipientOrRetentionZh} | ${ev.status} | ${ev.concreteNextActionZh} |`
    );
  }

  lines.push("", "## 5. 行动清单与预填字段摘要");
  for (const task of plan.tasks) {
    lines.push(`- [${task.status}] ${task.titleZh}`);
    for (const field of task.fields) {
      const val =
        options.includePersonalValues && options.resolvedValuesByFieldId?.[field.fieldId]
          ? scrubFreeTextPii(options.resolvedValuesByFieldId[field.fieldId]!)
          : field.redactedPreviewValue;
      lines.push(`  - ${field.labelZh}：${val}`);
    }
  }

  lines.push(
    "",
    `> 免责声明：${PRODUCT_DISCLAIMER_ZH} 本摘要为准备性分析，未修改或提交任何官方税务申报信息。`
  );
  return lines.join("\n");
}

export const SYNTHETIC_DEMO_PROFILES: Readonly<Record<string, TaxProfile>> = {
  shanghaiRenterWithChildAndParent: {
    schemaVersion: "1.0",
    profileId: "fixture-shanghai-renter-2026",
    revision: 1,
    taxYear: 2026,
    filingYear: 2027,
    filingStage: "annual_reconciliation",
    jurisdiction: "CN",
    isSyntheticDemo: true,
    person: {
      displayLabel: "林示例（合成演示）",
      residentStatus: "resident",
      onlyChild: knownFact(true, "synthetic_fixture"),
      personalPensionContributionYuan: knownFact("12000.00", "synthetic_fixture"),
      hasTaxHealthInsuranceCode: knownFact(true, "synthetic_fixture"),
      taxHealthInsurancePaidYuan: knownFact("2400.00", "synthetic_fixture"),
      taxHealthInsuranceEligibleMonths: knownFact(12, "synthetic_fixture")
    },
    employment: {
      primaryWorkCity: knownFact("上海市", "synthetic_fixture"),
      employerCount: knownFact(1, "synthetic_fixture"),
      changedJobsInYear: knownFact(false, "synthetic_fixture"),
      annualComprehensiveIncomeYuan: knownFact("300000.00", "synthetic_fixture"),
      annualPayrollDeductionsYuan: knownFact("36000.00", "synthetic_fixture"),
      payrollDeductionsVerified: knownFact(true, "synthetic_fixture"),
      prepaidTaxYuan: knownFact("18000.00", "synthetic_fixture"),
      annualBonusYuan: knownFact("36000.00", "synthetic_fixture"),
      annualBonusReceiptYear: knownFact(2026, "synthetic_fixture"),
      annualBonusQualifies: knownFact(true, "synthetic_fixture"),
      annualBonusCount: knownFact(1, "synthetic_fixture"),
      alreadyUsedSeparateBonusTax: knownFact(false, "synthetic_fixture")
    },
    household: {
      maritalStatus: "married",
      spouseOwnsHomeInWorkCity: knownFact(false, "synthetic_fixture"),
      spouseClaimsHousingLoan: knownFact(false, "synthetic_fixture"),
      spouseClaimsHousingRent: knownFact(false, "synthetic_fixture"),
      spouseSameWorkCity: knownFact(true, "synthetic_fixture"),
      children: [
        {
          childId: "child-1",
          birthYearMonth: "2023-07",
          inFullTimeEducation: knownFact(true, "synthetic_fixture"),
          parentalSplit: "full_100"
        }
      ],
      hasQualifyingElderlyParentOver60: knownFact(true, "synthetic_fixture"),
      elderlyEligibleMonths: knownFact(12, "synthetic_fixture"),
      elderlySiblingAllocationMode: "sole_child",
      rentsInPrimaryWorkCity: knownFact(true, "synthetic_fixture"),
      ownsHomeInPrimaryWorkCity: knownFact(false, "synthetic_fixture"),
      isLeaseSignatory: knownFact(true, "synthetic_fixture"),
      rentCityTier: "tier_1500",
      rentEligibleMonths: knownFact(12, "synthetic_fixture"),
      medicalRecords: [
        {
          patientId: "self-med",
          relation: "self",
          eligibleCatalogOutOfPocketYuan: knownFact("28000.00", "synthetic_fixture")
        }
      ]
    },
    alreadyClaimed: [
      {
        category: "elderly_support",
        claimedAmountYuan: knownFact("36000.00", "synthetic_fixture"),
        annualAllocationLocked: true
      },
      {
        category: "housing_rent",
        claimedAmountYuan: knownFact("0.00", "synthetic_fixture"),
        annualAllocationLocked: false
      }
    ],
    answers: [],
    evidence: [
      {
        evidenceId: "ev-rent-01",
        category: "housing_rent",
        status: "user_reports_available",
        taxYear: 2026,
        summaryRedacted: "已持有2026年度上海住房租赁合同副本"
      }
    ],
    createdAt: "2026-03-15T08:00:00.000Z",
    updatedAt: "2026-03-15T08:00:00.000Z"
  }
};
