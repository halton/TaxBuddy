import type { SensitiveDataClassification } from "@taxbuddy/tax-domain";

export const DEMO_FIXTURE_PAGE_ID = "demo-iit-deduction-form-v1" as const;
export const DEMO_FIXTURE_FINGERPRINT = "fp-demo-iit-form-v1-2026" as const;
export const DEMO_ADAPTER_VERSION = "0.1.0" as const;
export const DEFAULT_ALLOWED_DEMO_ORIGINS = ["http://127.0.0.1:4173"] as const;

export interface FieldMappingSpec {
  readonly fieldId: string;
  readonly domFieldKey: string;
  readonly expectedLabelSubstringZh: string;
  readonly classification: Exclude<SensitiveDataClassification, "CREDENTIAL">;
}

export const DEMO_FIXTURE_FIELD_MAPPINGS: readonly FieldMappingSpec[] = [
  {
    fieldId: "housing_rent.workCity",
    domFieldKey: "rent-work-city",
    expectedLabelSubstringZh: "主要工作城市",
    classification: "PERSONAL"
  },
  {
    fieldId: "housing_rent.cityTier",
    domFieldKey: "rent-city-tier",
    expectedLabelSubstringZh: "住房租金城市档次",
    classification: "PERSONAL"
  },
  {
    fieldId: "housing_rent.eligibleMonths",
    domFieldKey: "rent-eligible-months",
    expectedLabelSubstringZh: "本年实际租赁月数",
    classification: "PERSONAL"
  },
  {
    fieldId: "housing_loan.eligibleMonths",
    domFieldKey: "loan-eligible-months",
    expectedLabelSubstringZh: "本年首套房贷还息月数",
    classification: "PERSONAL"
  },
  {
    fieldId: "elderly_support.allocationMode",
    domFieldKey: "elderly-allocation-mode",
    expectedLabelSubstringZh: "赡养分摊方式",
    classification: "PERSONAL"
  },
  {
    fieldId: "elderly_support.monthlyAmountYuan",
    domFieldKey: "elderly-monthly-amount",
    expectedLabelSubstringZh: "月扣除标准",
    classification: "PERSONAL"
  },
  {
    fieldId: "infant_care.childBirthYearMonth",
    domFieldKey: "infant-birth-ym",
    expectedLabelSubstringZh: "婴幼儿出生年月",
    classification: "SENSITIVE"
  },
  {
    fieldId: "infant_care.parentalSplit",
    domFieldKey: "infant-parental-split",
    expectedLabelSubstringZh: "婴幼儿父母分配比例",
    classification: "PERSONAL"
  },
  {
    fieldId: "child_education.childBirthYearMonth",
    domFieldKey: "child-edu-birth-ym",
    expectedLabelSubstringZh: "子女出生年月",
    classification: "SENSITIVE"
  },
  {
    fieldId: "child_education.parentalSplit",
    domFieldKey: "child-edu-parental-split",
    expectedLabelSubstringZh: "子女教育父母分配比例",
    classification: "PERSONAL"
  },
  {
    fieldId: "continuing_edu.academicMonths",
    domFieldKey: "continuing-academic-months",
    expectedLabelSubstringZh: "学历继续教育在读月数",
    classification: "PERSONAL"
  },
  {
    fieldId: "continuing_edu.hasCatalogCert",
    domFieldKey: "continuing-has-cert",
    expectedLabelSubstringZh: "目录内职业资格证书",
    classification: "PERSONAL"
  },
  {
    fieldId: "serious_illness.catalogOutOfPocketYuan",
    domFieldKey: "medical-catalog-oop",
    expectedLabelSubstringZh: "医保目录内个人自付金额",
    classification: "HIGHLY_SENSITIVE"
  },
  {
    fieldId: "personal_pension.contributionYuan",
    domFieldKey: "pension-contribution",
    expectedLabelSubstringZh: "个人养老金年度实缴金额",
    classification: "SENSITIVE"
  },
  {
    fieldId: "tax_health_ins.paidYuan",
    domFieldKey: "health-ins-paid",
    expectedLabelSubstringZh: "税优健康险年度保费",
    classification: "SENSITIVE"
  },
  {
    fieldId: "annual_bonus.taxElection",
    domFieldKey: "bonus-tax-election",
    expectedLabelSubstringZh: "全年一次性奖金计税方式",
    classification: "PERSONAL"
  }
];
