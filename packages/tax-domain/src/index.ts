import { err, ok, TaxBuddyError, type Result } from "@taxbuddy/shared";
import { z } from "zod";

export const SUPPORTED_DOMAIN_SCHEMA_VERSION = "1.0" as const;

export const MOCK_DATA_BANNER_EN = "MOCK DATA — NOT FOR TAX FILING" as const;
export const MOCK_DATA_BANNER_ZH = "模拟数据，仅用于功能演示，不可用于实际税务申报。" as const;
export const PRODUCT_DISCLAIMER_EN =
  "TaxBuddy is an independent assistant and is not affiliated with or endorsed by any tax authority." as const;
export const PRODUCT_DISCLAIMER_ZH =
  "TaxBuddy（抵税棒棒棒）是独立的辅助工具，与任何税务机关不存在隶属、授权或官方背书关系。" as const;

export const TaxYearSchema = z.number().int().min(2019).max(2100);
export type TaxYear = z.infer<typeof TaxYearSchema>;

export const FilingStageSchema = z.enum(["withholding", "annual_reconciliation", "correction"]);
export type FilingStage = z.infer<typeof FilingStageSchema>;

export const ResidentStatusSchema = z.enum(["resident", "nonresident", "unknown"]);
export type ResidentStatus = z.infer<typeof ResidentStatusSchema>;

export const FactProvenanceSchema = z.enum([
  "user_assertion",
  "synthetic_fixture",
  "confirmed_import"
]);
export type FactProvenance = z.infer<typeof FactProvenanceSchema>;

export function createFactValueSchema<T extends z.ZodTypeAny>(valueSchema: T) {
  return z.discriminatedUnion("state", [
    z.object({
      state: z.literal("known"),
      value: valueSchema,
      provenance: FactProvenanceSchema
    }),
    z.object({
      state: z.literal("unknown")
    }),
    z.object({
      state: z.literal("skipped")
    })
  ]);
}

export type FactValue<T> =
  | { readonly state: "known"; readonly value: T; readonly provenance: FactProvenance }
  | { readonly state: "unknown" }
  | { readonly state: "skipped" };

export function knownFact<T>(
  value: T,
  provenance: FactProvenance = "user_assertion"
): FactValue<T> {
  return { state: "known", value, provenance };
}

export function unknownFact<T = never>(): FactValue<T> {
  return { state: "unknown" };
}

export function skippedFact<T = never>(): FactValue<T> {
  return { state: "skipped" };
}

export function unwrapKnownFact<T>(fact: FactValue<T> | undefined): T | undefined {
  return fact?.state === "known" ? fact.value : undefined;
}

export const SensitiveDataClassificationSchema = z.enum([
  "PUBLIC",
  "INTERNAL",
  "PERSONAL",
  "SENSITIVE",
  "HIGHLY_SENSITIVE",
  "CREDENTIAL"
]);
export type SensitiveDataClassification = z.infer<typeof SensitiveDataClassificationSchema>;

export const NonCredentialClassificationSchema = SensitiveDataClassificationSchema.refine(
  (val) => val !== "CREDENTIAL",
  { message: "Credentials must never enter the TaxBuddy domain model" }
);

export const DeductionCategorySchema = z.enum([
  "infant_care",
  "child_education",
  "continuing_education",
  "serious_illness_medical",
  "housing_loan_interest",
  "housing_rent",
  "elderly_support",
  "personal_pension",
  "tax_health_insurance",
  "public_donation",
  "payroll_deductions",
  "annual_bonus"
]);
export type DeductionCategory = z.infer<typeof DeductionCategorySchema>;

export const DeterminationStatusSchema = z.enum([
  "eligible",
  "possibly_eligible",
  "not_eligible",
  "insufficient_information",
  "requires_professional_review"
]);
export type DeterminationStatus = z.infer<typeof DeterminationStatusSchema>;

export const PolicyReviewStatusSchema = z.enum([
  "mock",
  "draft",
  "research_verified",
  "reviewed_for_execution",
  "retired"
]);
export type PolicyReviewStatus = z.infer<typeof PolicyReviewStatusSchema>;

export const EvidenceStatusSchema = z.enum([
  "not_requested",
  "missing",
  "user_reports_available",
  "details_checked",
  "mismatch",
  "needs_official_clarification"
]);
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;

export const RentCityTierSchema = z.enum(["tier_1500", "tier_1100", "tier_800", "unknown"]);
export type RentCityTier = z.infer<typeof RentCityTierSchema>;

export const ParentalSplitModeSchema = z.enum(["full_100", "half_50", "none_0", "unknown"]);
export type ParentalSplitMode = z.infer<typeof ParentalSplitModeSchema>;

export const SiblingAllocationModeSchema = z.enum([
  "sole_child",
  "equal_split",
  "agreed_split",
  "designated_split",
  "unknown"
]);
export type SiblingAllocationMode = z.infer<typeof SiblingAllocationModeSchema>;

const DecimalYuanStringSchema = z
  .string()
  .regex(/^-?\d+(?:\.\d{1,2})?$/, "Expected decimal CNY string with up to 2 decimal places");

export const PersonProfileSchema = z.object({
  displayLabel: z.string().min(1).max(64).default("本人"),
  residentStatus: ResidentStatusSchema,
  onlyChild: createFactValueSchema(z.boolean()).optional(),
  hasAcademicContinuingEducation: createFactValueSchema(z.boolean()).optional(),
  academicContinuingEduMonths: createFactValueSchema(z.number().int().min(0).max(12)).optional(),
  academicContinuingEduPriorMonths: createFactValueSchema(
    z.number().int().min(0).max(60)
  ).optional(),
  hasVocationalCertificateInYear: createFactValueSchema(z.boolean()).optional(),
  vocationalCertInNationalCatalog: createFactValueSchema(z.boolean()).optional(),
  personalPensionContributionYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  taxHealthInsurancePaidYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  hasTaxHealthInsuranceCode: createFactValueSchema(z.boolean()).optional(),
  taxHealthInsuranceEligibleMonths: createFactValueSchema(
    z.number().int().min(0).max(12)
  ).optional(),
  publicDonationPaidYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  hasQualifiedDonationReceipt: createFactValueSchema(z.boolean()).optional()
});
export type PersonProfile = z.infer<typeof PersonProfileSchema>;

export const ChildRecordSchema = z.object({
  childId: z.string().min(1),
  birthYearMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  inFullTimeEducation: createFactValueSchema(z.boolean()),
  parentalSplit: ParentalSplitModeSchema.default("unknown"),
  studiedAbroad: createFactValueSchema(z.boolean()).optional()
});
export type ChildRecord = z.infer<typeof ChildRecordSchema>;

export const MedicalRecordSchema = z.object({
  patientId: z.string().min(1),
  relation: z.enum(["self", "spouse", "minor_child", "parent_ineligible"]),
  eligibleCatalogOutOfPocketYuan: createFactValueSchema(DecimalYuanStringSchema)
});
export type MedicalRecord = z.infer<typeof MedicalRecordSchema>;

export const HouseholdProfileSchema = z.object({
  maritalStatus: z.enum(["single", "married", "unknown"]).default("unknown"),
  spouseAnnualComprehensiveIncomeYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  spouseAnnualDeductionsYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  spouseOwnsHomeInWorkCity: createFactValueSchema(z.boolean()).optional(),
  spouseClaimsHousingLoan: createFactValueSchema(z.boolean()).optional(),
  spouseClaimsHousingRent: createFactValueSchema(z.boolean()).optional(),
  spouseSameWorkCity: createFactValueSchema(z.boolean()).optional(),
  children: z.array(ChildRecordSchema).default([]),
  hasQualifyingElderlyParentOver60: createFactValueSchema(z.boolean()).optional(),
  elderlyEligibleMonths: createFactValueSchema(z.number().int().min(0).max(12)).optional(),
  elderlySiblingAllocationMode: SiblingAllocationModeSchema.optional(),
  elderlyMonthlyShareYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  supportsInLawsOnly: createFactValueSchema(z.boolean()).optional(),
  hasFirstHomeLoanInterest: createFactValueSchema(z.boolean()).optional(),
  housingLoanEligibleMonths: createFactValueSchema(z.number().int().min(0).max(12)).optional(),
  housingLoanPriorMonthsUsed: createFactValueSchema(z.number().int().min(0).max(360)).optional(),
  rentsInPrimaryWorkCity: createFactValueSchema(z.boolean()).optional(),
  ownsHomeInPrimaryWorkCity: createFactValueSchema(z.boolean()).optional(),
  isLeaseSignatory: createFactValueSchema(z.boolean()).optional(),
  rentCityTier: RentCityTierSchema.optional(),
  rentEligibleMonths: createFactValueSchema(z.number().int().min(0).max(12)).optional(),
  medicalRecords: z.array(MedicalRecordSchema).default([])
});
export type HouseholdProfile = z.infer<typeof HouseholdProfileSchema>;

export const EmploymentProfileSchema = z.object({
  primaryWorkCity: createFactValueSchema(z.string().min(1).max(64)).optional(),
  employerCount: createFactValueSchema(z.number().int().min(0).max(20)).optional(),
  changedJobsInYear: createFactValueSchema(z.boolean()).optional(),
  annualComprehensiveIncomeYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  annualPayrollDeductionsYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  payrollDeductionsVerified: createFactValueSchema(z.boolean()).optional(),
  prepaidTaxYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  annualBonusYuan: createFactValueSchema(DecimalYuanStringSchema).optional(),
  annualBonusReceiptYear: createFactValueSchema(TaxYearSchema).optional(),
  annualBonusQualifies: createFactValueSchema(z.boolean()).optional(),
  annualBonusCount: createFactValueSchema(z.number().int().min(0).max(10)).optional(),
  alreadyUsedSeparateBonusTax: createFactValueSchema(z.boolean()).optional(),
  hasDonationOnSeparateBonus: createFactValueSchema(z.boolean()).optional()
});
export type EmploymentProfile = z.infer<typeof EmploymentProfileSchema>;

export const TaxAnswerSchema = z.object({
  questionId: z.string().min(1),
  category: DeductionCategorySchema.optional(),
  classification: NonCredentialClassificationSchema,
  answer: createFactValueSchema(
    z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])
  ),
  answeredAt: z.string().datetime()
});
export type TaxAnswer = z.infer<typeof TaxAnswerSchema>;

export const AlreadyClaimedItemSchema = z.object({
  category: DeductionCategorySchema,
  claimedAmountYuan: createFactValueSchema(DecimalYuanStringSchema),
  annualAllocationLocked: z.boolean().default(false)
});
export type AlreadyClaimedItem = z.infer<typeof AlreadyClaimedItemSchema>;

export const EvidenceReferenceSchema = z.object({
  evidenceId: z.string().min(1),
  category: DeductionCategorySchema,
  status: EvidenceStatusSchema,
  taxYear: TaxYearSchema,
  summaryRedacted: z.string().min(1).max(240)
});
export type EvidenceReference = z.infer<typeof EvidenceReferenceSchema>;

export const TaxProfileSchema = z
  .object({
    schemaVersion: z.literal(SUPPORTED_DOMAIN_SCHEMA_VERSION),
    profileId: z.string().min(1),
    revision: z.number().int().min(1),
    taxYear: TaxYearSchema,
    filingYear: TaxYearSchema.optional(),
    filingStage: FilingStageSchema,
    jurisdiction: z.literal("CN"),
    isSyntheticDemo: z.boolean().default(true),
    person: PersonProfileSchema,
    employment: EmploymentProfileSchema.optional(),
    household: HouseholdProfileSchema.optional(),
    alreadyClaimed: z.array(AlreadyClaimedItemSchema).default([]),
    answers: z.array(TaxAnswerSchema).default([]),
    evidence: z.array(EvidenceReferenceSchema).default([]),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime()
  })
  .strict();
export type TaxProfile = z.infer<typeof TaxProfileSchema>;

export const TaxRuleSourceSchema = z.object({
  sourceId: z.string().regex(/^S\d{2}$/),
  issuer: z.string().min(1),
  documentTitle: z.string().min(1),
  documentNumber: z.string().optional(),
  url: z.string().url(),
  publishedDate: z.string().optional(),
  retrievedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scopeNoteZh: z.string().min(1),
  supersedesSourceIds: z.array(z.string()).default([])
});
export type TaxRuleSource = z.infer<typeof TaxRuleSourceSchema>;

export const TaxRuleSchema = z.object({
  ruleId: z.string().min(1),
  version: z.string().min(1),
  category: DeductionCategorySchema,
  jurisdiction: z.literal("CN"),
  applicableTaxYears: z.array(TaxYearSchema).min(1),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  reviewStatus: PolicyReviewStatusSchema,
  reviewedBy: z.string().optional(),
  sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1),
  standardSummaryZh: z.string().min(1),
  incompatibleWith: z.array(DeductionCategorySchema).default([]),
  mockBanner: z.string().optional()
});
export type TaxRule = z.infer<typeof TaxRuleSchema>;

export const RuleSetSchema = z.object({
  ruleSetVersion: z.string().min(1),
  jurisdiction: z.literal("CN"),
  reviewStatus: PolicyReviewStatusSchema,
  checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rules: z.array(TaxRuleSchema).min(1),
  sources: z.array(TaxRuleSourceSchema).min(1)
});
export type RuleSet = z.infer<typeof RuleSetSchema>;

export const DeductionScreeningQuestionSchema = z.object({
  questionId: z.string().min(1),
  groupIndex: z.number().int().min(1),
  category: DeductionCategorySchema,
  promptZh: z.string().min(1),
  whyAskedZh: z.string().min(1),
  followUpFields: z.array(z.string()).default([]),
  sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1)
});
export type DeductionScreeningQuestion = z.infer<typeof DeductionScreeningQuestionSchema>;

export const EvidenceRequirementSchema = z.object({
  requirementId: z.string().min(1),
  category: DeductionCategorySchema,
  titleZh: z.string().min(1),
  filingFieldsZh: z.array(z.string()).min(1),
  evidenceNature: z.enum(["retain_for_audit", "submit_or_verify", "reconcile_record"]),
  isStatutoryRequirement: z.boolean(),
  issuerZh: z.string().min(1),
  acquisitionChannelZh: z.string().min(1),
  recipientOrRetentionZh: z.string().min(1),
  retentionRuleZh: z.string().min(1),
  retentionStartEventZh: z.string().min(1),
  defaultNextActionZh: z.string().min(1),
  sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1)
});
export type EvidenceRequirement = z.infer<typeof EvidenceRequirementSchema>;

export const EvidenceChecklistItemSchema = EvidenceRequirementSchema.extend({
  taxYear: TaxYearSchema,
  status: EvidenceStatusSchema,
  concreteNextActionZh: z.string().min(1)
});
export type EvidenceChecklistItem = z.infer<typeof EvidenceChecklistItemSchema>;

export const DeductionEligibilitySchema = z.object({
  category: DeductionCategorySchema,
  titleZh: z.string().min(1),
  taxYear: TaxYearSchema,
  jurisdiction: z.literal("CN"),
  ruleId: z.string().min(1),
  ruleSetVersion: z.string().min(1),
  ruleReviewStatus: PolicyReviewStatusSchema,
  sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1),
  status: DeterminationStatusSchema,
  reasonCode: z.string().min(1),
  explanationZh: z.string().min(1),
  eligibleMonths: z.number().int().min(0).max(12),
  allocationSummaryZh: z.string().min(1),
  possibleAnnualDeductionYuan: DecimalYuanStringSchema,
  alreadyClaimedDeductionYuan: DecimalYuanStringSchema.nullable(),
  unclaimedAmountToVerifyYuan: DecimalYuanStringSchema.nullable(),
  missingFacts: z.array(z.string()),
  incompatibleCategories: z.array(DeductionCategorySchema).default([]),
  evidenceStatus: EvidenceStatusSchema,
  isMockDetermination: z.boolean()
});
export type DeductionEligibility = z.infer<typeof DeductionEligibilitySchema>;
export type DeductionCandidate = DeductionEligibility;
export type DeductionOpportunity = DeductionEligibility;

export const BonusTaxElectionSchema = z.enum(["separate", "merged", "equal"]);
export type BonusTaxElection = z.infer<typeof BonusTaxElectionSchema>;

export const TaxComputationScenarioSchema = z.object({
  scenarioId: z.string().min(1),
  labelZh: z.string().min(1),
  election: z.enum(["separate", "merged"]),
  comprehensiveIncomeYuan: DecimalYuanStringSchema,
  bonusIncomeYuan: DecimalYuanStringSchema,
  annualDeductionsYuan: DecimalYuanStringSchema,
  comprehensiveTaxableBaseYuan: DecimalYuanStringSchema,
  comprehensiveTaxYuan: DecimalYuanStringSchema,
  bonusTaxYuan: DecimalYuanStringSchema,
  totalAnnualTaxYuan: DecimalYuanStringSchema,
  estimatedBalanceAfterPrepaidYuan: DecimalYuanStringSchema.nullable()
});
export type TaxComputationScenario = z.infer<typeof TaxComputationScenarioSchema>;

export const BonusComparisonResultSchema = z.discriminatedUnion("comparisonStatus", [
  z.object({
    comparisonStatus: z.literal("compared"),
    taxYear: TaxYearSchema,
    filingYear: TaxYearSchema.optional(),
    separateScenario: TaxComputationScenarioSchema,
    mergedScenario: TaxComputationScenarioSchema,
    lowerTaxOption: BonusTaxElectionSchema,
    differenceYuan: DecimalYuanStringSchema,
    crossedBonusCliffWarningZh: z.string().optional(),
    assumptionsZh: z.array(z.string()).min(1),
    sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1)
  }),
  z.object({
    comparisonStatus: z.enum([
      "blocked",
      "insufficient_information",
      "requires_professional_review"
    ]),
    taxYear: TaxYearSchema,
    reasonCode: z.string().min(1),
    explanationZh: z.string().min(1),
    missingFacts: z.array(z.string()).default([]),
    sourceIds: z.array(z.string().regex(/^S\d{2}$/)).min(1)
  })
]);
export type BonusComparisonResult = z.infer<typeof BonusComparisonResultSchema>;

export const ConsentScopeSchema = z.enum([
  "read_demo_page",
  "ai_provider_request",
  "write_demo_fields",
  "export_sensitive_summary"
]);
export type ConsentScope = z.infer<typeof ConsentScopeSchema>;

export const ConsentRecordSchema = z.object({
  consentId: z.string().min(1),
  scope: ConsentScopeSchema,
  grantedAt: z.string().datetime(),
  expiresAt: z.string().datetime().optional(),
  targetOrigin: z.string().optional(),
  revokedAt: z.string().datetime().optional()
});
export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;

export function parseTaxProfile(input: unknown): Result<TaxProfile> {
  if (typeof input !== "object" || input === null) {
    return err(new TaxBuddyError("SCHEMA_VALIDATION_FAILED", "税务档案格式无效：必须是对象"));
  }
  const candidate = input as Record<string, unknown>;
  if ("schemaVersion" in candidate && candidate.schemaVersion !== SUPPORTED_DOMAIN_SCHEMA_VERSION) {
    return err(
      new TaxBuddyError(
        "UNSUPPORTED_SCHEMA_VERSION",
        `不支持的 TaxProfile 版本：${String(candidate.schemaVersion)}`
      )
    );
  }

  const parsed = TaxProfileSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const hasCredentialError = parsed.error.issues.some((issue) =>
      issue.message.includes("Credentials must never enter")
    );
    return err(
      new TaxBuddyError(
        "SCHEMA_VALIDATION_FAILED",
        hasCredentialError
          ? "禁止将密码或验证码等凭据写入税务档案"
          : `税务档案校验失败：${firstIssue?.path.join(".") ?? "root"} ${firstIssue?.message ?? ""}`.trim()
      )
    );
  }
  return ok(parsed.data);
}
