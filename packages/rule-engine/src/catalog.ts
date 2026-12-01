import { yuanToFen } from "@taxbuddy/shared";
import {
  MOCK_DATA_BANNER_EN,
  type DeductionCategory,
  type DeductionScreeningQuestion,
  type EvidenceRequirement,
  type RuleSet,
  type TaxRule,
  type TaxRuleSource
} from "@taxbuddy/tax-domain";

export const POLICY_RESEARCH_CHECKED_AT = "2026-12-01" as const;
export const FIVE_YEAR_RETENTION_RULE_ZH = "自法定汇算清缴期结束后保存五年" as const;

export const CATEGORY_LABELS_ZH: Readonly<Record<DeductionCategory, string>> = {
  infant_care: "3岁以下婴幼儿照护",
  child_education: "子女教育",
  elderly_support: "赡养老人",
  housing_loan_interest: "住房贷款利息",
  housing_rent: "住房租金",
  continuing_education: "继续教育",
  serious_illness_medical: "大病医疗",
  personal_pension: "个人养老金",
  tax_health_insurance: "税优商业健康险",
  public_donation: "公益慈善事业捐赠",
  payroll_deductions: "三险一金及企业/职业年金核对",
  annual_bonus: "全年一次性奖金计税方式选择"
};

export const MOCK_STANDARD_AMOUNTS_FEN = {
  annualBasicDeductionFen: yuanToFen("60000.00"),
  infantCareMonthlyFen: yuanToFen("2000.00"),
  childEducationMonthlyFen: yuanToFen("2000.00"),
  elderlySoleMonthlyFen: yuanToFen("3000.00"),
  elderlyNonSoleCapMonthlyFen: yuanToFen("1500.00"),
  housingLoanMonthlyFen: yuanToFen("1000.00"),
  housingLoanMaxMonths: 240,
  rentTier1500MonthlyFen: yuanToFen("1500.00"),
  rentTier1100MonthlyFen: yuanToFen("1100.00"),
  rentTier800MonthlyFen: yuanToFen("800.00"),
  academicContinuingEduMonthlyFen: yuanToFen("400.00"),
  academicContinuingEduMaxMonths: 48,
  vocationalCertAnnualFen: yuanToFen("3600.00"),
  seriousIllnessThresholdFen: yuanToFen("15000.00"),
  seriousIllnessCapFen: yuanToFen("80000.00"),
  personalPensionAnnualCapFen: yuanToFen("12000.00"),
  taxHealthInsuranceAnnualCapFen: yuanToFen("2400.00"),
  taxHealthInsuranceMonthlyCapFen: yuanToFen("200.00"),
  publicDonationGeneralRatioBps: 3000
} as const;

export const OFFICIAL_POLICY_SOURCES: readonly TaxRuleSource[] = [
  {
    sourceId: "S01",
    issuer: "全国人大常委会",
    documentTitle: "中华人民共和国个人所得税法",
    publishedDate: "2018-08-31",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c100009/c5193028/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "居民身份、综合所得、6万元减除费用、专项扣除及综合所得税率表",
    supersedesSourceIds: []
  },
  {
    sourceId: "S02",
    issuer: "国务院",
    documentTitle: "个人所得税专项附加扣除暂行办法",
    documentNumber: "国发〔2018〕41号",
    publishedDate: "2018-12-13",
    url: "https://www.gov.cn/zhengce/content/2018-12/22/content_5351181.htm",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "专项附加扣除资格、分摊、房贷与租金互斥及不可跨年结转",
    supersedesSourceIds: []
  },
  {
    sourceId: "S03",
    issuer: "国务院",
    documentTitle: "关于提高个人所得税有关专项附加扣除标准的通知",
    documentNumber: "国发〔2023〕13号",
    publishedDate: "2023-08-28",
    url: "https://www.gov.cn/zhengce/content/202308/content_6901206.htm",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh:
      "自2023年起婴幼儿照护/子女教育提高至2000元/月，赡养老人提高至3000元/月（非独生上限1500元/月）",
    supersedesSourceIds: ["S02", "S05"]
  },
  {
    sourceId: "S04",
    issuer: "国家税务总局",
    documentTitle: "个人所得税专项附加扣除操作办法（试行）",
    documentNumber: "国家税务总局公告2022年第7号",
    publishedDate: "2022-03-25",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c100012/c5196775/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "扣除起止月份、申报字段、留存备查资料及自法定汇算期结束后保存五年",
    supersedesSourceIds: []
  },
  {
    sourceId: "S05",
    issuer: "国务院",
    documentTitle: "关于设立3岁以下婴幼儿照护个人所得税专项附加扣除的通知",
    documentNumber: "国发〔2022〕8号",
    publishedDate: "2022-03-19",
    url: "https://www.gov.cn/zhengce/content/2022-03/28/content_5682013.htm",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "设立3岁以下婴幼儿照护扣除及父母100%/50%分摊规则",
    supersedesSourceIds: []
  },
  {
    sourceId: "S06",
    issuer: "财政部、国家税务总局",
    documentTitle: "关于延续实施全年一次性奖金个人所得税政策的公告",
    documentNumber: "财政部 税务总局公告2023年第30号",
    publishedDate: "2023-08-18",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c102416/c5211524/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "居民个人全年一次性奖金单独计税或并入综合所得，延续执行至2027-12-31",
    supersedesSourceIds: ["S07"]
  },
  {
    sourceId: "S07",
    issuer: "国家税务总局",
    documentTitle: "关于调整个人取得全年一次性奖金等计算征收个人所得税方法问题的通知",
    documentNumber: "国税发〔2005〕9号",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c100012/c5193660/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "合格全年一次性奖金定义及每纳税年度仅限一次；第二条旧算法自2019年起废止",
    supersedesSourceIds: []
  },
  {
    sourceId: "S08",
    issuer: "财政部、国家税务总局",
    documentTitle: "关于在全国范围实施个人养老金个人所得税优惠政策的公告",
    documentNumber: "财政部 税务总局公告2024年第21号",
    publishedDate: "2024-12-12",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c102416/c5237110/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "自2024年起全国个人养老金每年12000元限额据实扣除，领取单独按3%计税",
    supersedesSourceIds: ["S16"]
  },
  {
    sourceId: "S09",
    issuer: "国家税务总局所得税司",
    documentTitle: "个人养老金一站式申报官方指引",
    publishedDate: "2024-12-12",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c100016/c5237114/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "个税APP个人养老金扣除管理一站式免下载凭证申报操作指引",
    supersedesSourceIds: []
  },
  {
    sourceId: "S10",
    issuer: "财政部、国家税务总局、保监会",
    documentTitle: "关于将商业健康保险个人所得税试点政策推广到全国范围实施的通知",
    documentNumber: "财税〔2017〕39号",
    publishedDate: "2017-04-28",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c102416/c5202544/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "符合规定的商业健康保险限额2400元/年（200元/月）及保单凭证要求",
    supersedesSourceIds: []
  },
  {
    sourceId: "S11",
    issuer: "国家税务总局",
    documentTitle: "商业健康保险税前扣除是否需要税优识别码问答",
    url: "https://www.chinatax.gov.cn/chinatax/n810356/n3255681/c5234212/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "未取得税优识别码的商业健康保险支出不得税前扣除",
    supersedesSourceIds: []
  },
  {
    sourceId: "S12",
    issuer: "财政部、国家税务总局",
    documentTitle: "关于公益慈善事业捐赠个人所得税政策的公告",
    documentNumber: "财政部 税务总局公告2019年第99号",
    publishedDate: "2019-12-30",
    url: "https://www.chinatax.gov.cn/chinatax/n810341/n810765/c101653/202001/c5149328/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "公益慈善捐赠一般30%限额、捐赠票据、明细表及单独计税奖金捐赠特殊处理",
    supersedesSourceIds: []
  },
  {
    sourceId: "S13",
    issuer: "国家税务总局固镇县税务局",
    documentTitle: "纳税人如何查询大病医疗专项附加扣除的金额答复",
    publishedDate: "2026-03-03",
    url: "https://www.guzhen.gov.cn/zfxxgk/public/29641/52800205.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "国家医保服务平台APP年度费用汇总查询及医保目录内个人自付票据核对",
    supersedesSourceIds: []
  },
  {
    sourceId: "S14",
    issuer: "国家税务总局",
    documentTitle: "个人所得税综合所得汇算清缴管理办法",
    documentNumber: "国家税务总局令第57号",
    publishedDate: "2025-02-26",
    url: "https://fgk.chinatax.gov.cn/zcfgk/c100011/c5238560/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "汇算清缴公式、次年3月1日至6月30日办理期、可补充扣除项与5年留存",
    supersedesSourceIds: []
  },
  {
    sourceId: "S15",
    issuer: "国家税务总局佛山市税务局",
    documentTitle: "个人所得税税率（预扣率、核定征收率、所得率）表",
    publishedDate: "2025-10-09",
    url: "https://guangdong.chinatax.gov.cn/gdsw/fssw_nsrxt_kjxz/2025-10/09/content_b02be06c906e46bca00673beb9e7783a.shtml",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "交叉核对综合所得年度7级超额累进税率表与按月换算税率表数值",
    supersedesSourceIds: []
  },
  {
    sourceId: "S16",
    issuer: "国家税务总局",
    documentTitle: "享受个人养老金税收优惠政策三步走",
    url: "https://www.chinatax.gov.cn/chinatax/n810341/n810760/c5183237/content.html",
    retrievedAt: POLICY_RESEARCH_CHECKED_AT,
    scopeNoteZh: "国家社会保险公共服务平台查询下载个人养老金缴费凭证渠道说明",
    supersedesSourceIds: []
  }
];

export const MOCK_TAX_RULES_2026: readonly TaxRule[] = [
  {
    ruleId: "mock-cn-infant-care-2026",
    version: "1.0.0",
    category: "infant_care",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2023-01-01",
    reviewStatus: "mock",
    sourceIds: ["S03", "S04", "S05"],
    standardSummaryZh:
      "每个未满3周岁婴幼儿每月2,000元定额（出生当月至满3岁前一月），父母100%/0%或50%/50%",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-child-education-2026",
    version: "1.0.0",
    category: "child_education",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2023-01-01",
    reviewStatus: "mock",
    sourceIds: ["S02", "S03", "S04"],
    standardSummaryZh:
      "年满3岁学前教育及全日制学历教育每个子女每月2,000元定额，父母100%/0%或50%/50%",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-elderly-support-2026",
    version: "1.0.0",
    category: "elderly_support",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2023-01-01",
    reviewStatus: "mock",
    sourceIds: ["S02", "S03", "S04"],
    standardSummaryZh:
      "赡养年满60岁父母，独生子女每月3,000元；非独生分摊3,000元且每人每月上限1,500元",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-housing-loan-2026",
    version: "1.0.0",
    category: "housing_loan_interest",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2019-01-01",
    reviewStatus: "mock",
    sourceIds: ["S02", "S04"],
    standardSummaryZh: "首套住房贷款利息每月1,000元定额，最长不超过240个月；与住房租金年度互斥",
    incompatibleWith: ["housing_rent"],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-housing-rent-2026",
    version: "1.0.0",
    category: "housing_rent",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2019-01-01",
    reviewStatus: "mock",
    sourceIds: ["S02", "S04"],
    standardSummaryZh:
      "主要工作城市无自有住房实际租房，按城市档次每月1,500 / 1,100 / 800元定额；与房贷利息互斥",
    incompatibleWith: ["housing_loan_interest"],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-continuing-edu-2026",
    version: "1.0.0",
    category: "continuing_education",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2019-01-01",
    reviewStatus: "mock",
    sourceIds: ["S02", "S04"],
    standardSummaryZh:
      "境内学历（学位）继续教育每月400元（最长48个月）；目录内职业资格取得证书当年3,600元",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-serious-illness-2026",
    version: "1.0.0",
    category: "serious_illness_medical",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2019-01-01",
    reviewStatus: "mock",
    sourceIds: ["S02", "S04", "S13"],
    standardSummaryZh:
      "本人、配偶或未成年子女医保目录内个人自付按患者分别超过15,000元部分，在80,000元限额内汇算据实扣除",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-personal-pension-2026",
    version: "1.0.0",
    category: "personal_pension",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2024-01-01",
    reviewStatus: "mock",
    sourceIds: ["S08", "S09", "S14", "S16"],
    standardSummaryZh:
      "当年向个人养老金资金账户实际缴费，在12,000元/年限额内据实扣除（领取环节单独按3%计税）",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-tax-health-ins-2026",
    version: "1.0.0",
    category: "tax_health_insurance",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2017-07-01",
    reviewStatus: "mock",
    sourceIds: ["S10", "S11"],
    standardSummaryZh: "持有效税优识别码的商业健康保险实际支出，限额2,400元/年（200元/月）",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-public-donation-2026",
    version: "1.0.0",
    category: "public_donation",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2019-01-01",
    reviewStatus: "mock",
    sourceIds: ["S01", "S12"],
    standardSummaryZh:
      "通过合格公益组织或国家机关捐赠并取得捐赠票据，一般在应纳税所得额30%限额内扣除",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-payroll-reconcile-2026",
    version: "1.0.0",
    category: "payroll_deductions",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2019-01-01",
    reviewStatus: "mock",
    sourceIds: ["S01", "S14"],
    standardSummaryZh:
      "核对基本养老/医疗/失业保险、住房公积金及企业/职业年金个人实际合规缴存与单位已报金额",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  },
  {
    ruleId: "mock-cn-annual-bonus-2026",
    version: "1.0.0",
    category: "annual_bonus",
    jurisdiction: "CN",
    applicableTaxYears: [2024, 2025, 2026, 2027],
    effectiveFrom: "2023-08-18",
    effectiveTo: "2027-12-31",
    reviewStatus: "mock",
    sourceIds: ["S01", "S06", "S07", "S12", "S15"],
    standardSummaryZh:
      "居民个人合格全年一次性奖金每年限一次可选单独计税或并入综合所得（政策延续至2027-12-31）",
    incompatibleWith: [],
    mockBanner: MOCK_DATA_BANNER_EN
  }
];

export const MOCK_RULESET_2026: RuleSet = {
  ruleSetVersion: "mock-2026.1",
  jurisdiction: "CN",
  reviewStatus: "mock",
  checkedAt: POLICY_RESEARCH_CHECKED_AT,
  rules: [...MOCK_TAX_RULES_2026],
  sources: [...OFFICIAL_POLICY_SOURCES]
};

export const PROACTIVE_SCREENING_QUESTIONS: readonly DeductionScreeningQuestion[] = [
  {
    questionId: "q-infant-care",
    groupIndex: 1,
    category: "infant_care",
    promptZh: "本税年内是否有未满3周岁的婴幼儿子女？",
    whyAskedZh: "排查每个婴幼儿每月2,000元的3岁以下婴幼儿照护专项附加扣除",
    followUpFields: ["birthYearMonth", "parentalSplit", "alreadyClaimed"],
    sourceIds: ["S03", "S04", "S05"]
  },
  {
    questionId: "q-child-education",
    groupIndex: 1,
    category: "child_education",
    promptZh: "是否有年满3周岁处于学前阶段或正在接受全日制学历教育的子女？",
    whyAskedZh: "排查每个子女每月2,000元的子女教育扣除，并核对满3周岁当月衔接",
    followUpFields: ["birthYearMonth", "inFullTimeEducation", "parentalSplit", "studiedAbroad"],
    sourceIds: ["S02", "S03", "S04"]
  },
  {
    questionId: "q-elderly-support",
    groupIndex: 2,
    category: "elderly_support",
    promptZh:
      "是否赡养年满60周岁的父母（或子女均已去世的年满60周岁祖父母/外祖父母）？是否独生子女？",
    whyAskedZh: "排查独生每月3,000元或非独生分摊（每人上限1,500元）的赡养老人扣除",
    followUpFields: [
      "onlyChild",
      "elderlyEligibleMonths",
      "elderlySiblingAllocationMode",
      "elderlyMonthlyShareYuan"
    ],
    sourceIds: ["S02", "S03", "S04"]
  },
  {
    questionId: "q-housing-loan",
    groupIndex: 3,
    category: "housing_loan_interest",
    promptZh: "本人或配偶是否正在偿还符合首套住房贷款利率认定的境内住房贷款利息？",
    whyAskedZh: "排查每月1,000元（最长240个月）的首套住房贷款利息扣除及夫妻约定",
    followUpFields: [
      "housingLoanEligibleMonths",
      "housingLoanPriorMonthsUsed",
      "spouseClaimsHousingRent"
    ],
    sourceIds: ["S02", "S04"]
  },
  {
    questionId: "q-housing-rent",
    groupIndex: 3,
    category: "housing_rent",
    promptZh: "是否在主要工作城市本人及配偶均无自有住房，并实际租房居住？",
    whyAskedZh: "排查每月1,500/1,100/800元住房租金扣除，并检查与房贷利息年度互斥",
    followUpFields: [
      "primaryWorkCity",
      "rentCityTier",
      "rentEligibleMonths",
      "isLeaseSignatory",
      "spouseOwnsHomeInWorkCity"
    ],
    sourceIds: ["S02", "S04"]
  },
  {
    questionId: "q-continuing-education",
    groupIndex: 4,
    category: "continuing_education",
    promptZh: "本税年是否在中国境内接受学历（学位）继续教育，或新取得《国家职业资格目录》内证书？",
    whyAskedZh: "排查学历继续教育400元/月（最长48个月）与职业资格证书当年3,600元扣除",
    followUpFields: [
      "academicContinuingEduMonths",
      "academicContinuingEduPriorMonths",
      "vocationalCertInNationalCatalog"
    ],
    sourceIds: ["S02", "S04"]
  },
  {
    questionId: "q-serious-illness",
    groupIndex: 5,
    category: "serious_illness_medical",
    promptZh:
      "本人、配偶或未成年子女本税年是否有较高的医保目录内个人自付医药费（单人累计超15,000元）？",
    whyAskedZh: "排查年度汇算清缴时单人最高80,000元的大病医疗据实扣除",
    followUpFields: ["patientRelation", "eligibleCatalogOutOfPocketYuan"],
    sourceIds: ["S02", "S04", "S13"]
  },
  {
    questionId: "q-personal-pension",
    groupIndex: 6,
    category: "personal_pension",
    promptZh: "本税年是否向本人个人养老金资金账户实际缴存资金？",
    whyAskedZh: "排查每年最高12,000元的个人养老金递延纳税扣除",
    followUpFields: ["personalPensionContributionYuan", "alreadyClaimed"],
    sourceIds: ["S08", "S09", "S16"]
  },
  {
    questionId: "q-tax-health-insurance",
    groupIndex: 6,
    category: "tax_health_insurance",
    promptZh: "是否购买带有“税优识别码”的商业健康保险并在本税年实际缴费？",
    whyAskedZh: "排查最高2,400元/年（200元/月）的税优健康险税前扣除",
    followUpFields: [
      "hasTaxHealthInsuranceCode",
      "taxHealthInsurancePaidYuan",
      "taxHealthInsuranceEligibleMonths"
    ],
    sourceIds: ["S10", "S11"]
  },
  {
    questionId: "q-public-donation",
    groupIndex: 6,
    category: "public_donation",
    promptZh: "是否通过境内合格公益性社会组织或县级以上国家机关捐赠并能取得公益事业捐赠票据？",
    whyAskedZh: "排查应纳税所得额30%（或特定全额）限额内的公益慈善捐赠扣除",
    followUpFields: ["publicDonationPaidYuan", "hasQualifiedDonationReceipt"],
    sourceIds: ["S01", "S12"]
  },
  {
    questionId: "q-payroll-deductions",
    groupIndex: 7,
    category: "payroll_deductions",
    promptZh: "工资单中的三险一金和企业/职业年金个人缴费，与个税已申报记录是否一致？",
    whyAskedZh: "核对专项扣除与其他扣除预填数据是否漏报，同时防止重复扣减",
    followUpFields: ["annualPayrollDeductionsYuan", "payrollDeductionsVerified"],
    sourceIds: ["S01", "S14"]
  },
  {
    questionId: "q-annual-bonus",
    groupIndex: 7,
    category: "annual_bonus",
    promptZh: "本税年是否实际取得全年一次性奖金（年终奖）？是否有多笔或已使用过单独计税？",
    whyAskedZh: "比较全年一次性奖金单独计税与并入综合所得两种合法计税方案的全年总税负",
    followUpFields: ["annualBonusYuan", "annualBonusQualifies", "alreadyUsedSeparateBonusTax"],
    sourceIds: ["S06", "S07", "S15"]
  }
];

export const EVIDENCE_REQUIREMENTS_CATALOG: readonly EvidenceRequirement[] = [
  {
    requirementId: "ev-infant-care",
    category: "infant_care",
    titleZh: "婴幼儿出生医学证明及身份证件信息",
    filingFieldsZh: ["子女姓名", "证件类型及号码", "出生日期", "父母扣除分配比例"],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "分娩医疗机构 / 卫生健康行政部门 / 公安户籍部门",
    acquisitionChannelZh:
      "核对家中已有出生医学证明；遗失可向原签发医院或当地卫健部门咨询补办，无需向TaxBuddy上传原件",
    recipientOrRetentionZh: "在官方个税渠道或扣缴单位填报信息；出生医学证明等由本人留存备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh: "核对子女出生年月及与配偶约定的分配比例（100%或50%）",
    sourceIds: ["S04"]
  },
  {
    requirementId: "ev-child-education",
    category: "child_education",
    titleZh: "子女就读信息及（如境外就读）境外教育佐证资料",
    filingFieldsZh: [
      "子女姓名及证件号",
      "当前受教育阶段及起止时间",
      "就读学校",
      "父母扣除分配比例"
    ],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "就读学校教务部门 / 教育部学信网（高等教育辅助核对） / 境外院校及出入境签发机构",
    acquisitionChannelZh:
      "国内就读核对入学通知或学籍信息（不普遍要求学费发票）；境外就读向学校获取录取通知书并核对本人留学签证记录",
    recipientOrRetentionZh: "官方个税渠道填报字段；境外学校录取通知书、留学签证等由本人留存备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh: "确认受教育阶段起止年月；如属境外就读，整理录取通知书与留学签证备查",
    sourceIds: ["S02", "S04"]
  },
  {
    requirementId: "ev-elderly-support",
    category: "elderly_support",
    titleZh: "被赡养人身份信息及（非独生约定/指定分摊时）书面分摊协议",
    filingFieldsZh: [
      "是否独生子女",
      "被赡养人姓名、证件号及关系",
      "月扣除金额",
      "共同赡养人及分摊方式"
    ],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "公安户籍身份资料 / 共同赡养人与被赡养人签署",
    acquisitionChannelZh:
      "核对年满60周岁父母身份信息；非独生采用约定或指定分摊时，由真实赡养人/被赡养人签署书面分摊协议",
    recipientOrRetentionZh:
      "官方个税渠道填报字段；约定或指定分摊的书面协议由本人留存备查（无需开具赡养发票）",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh: "确认父母满60周岁当月及兄弟姐妹分摊额度（每人每月不超过1,500元）",
    sourceIds: ["S02", "S04"]
  },
  {
    requirementId: "ev-housing-loan",
    category: "housing_loan_interest",
    titleZh: "首套住房贷款合同及贷款还款支出凭证",
    filingFieldsZh: [
      "房屋权属与坐落地址",
      "贷款方式（商贷/公积金）",
      "贷款银行",
      "贷款合同编号",
      "贷款期限与首次还款日期"
    ],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "商业贷款经办银行 / 各地住房公积金管理中心",
    acquisitionChannelZh:
      "通过贷款银行手机银行APP“个人房贷/贷款详情”或住房公积金中心查询合同编号、首套利率属性与年度还款明细",
    recipientOrRetentionZh: "官方个税渠道填报字段；住房贷款合同与还款支出凭证由本人留存备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh: "在贷款银行APP或公积金渠道核对合同编号、首次还款年月及本年实际还息月份",
    sourceIds: ["S02", "S04"]
  },
  {
    requirementId: "ev-housing-rent",
    category: "housing_rent",
    titleZh: "住房租赁合同或协议",
    filingFieldsZh: [
      "主要工作城市",
      "租赁住房坐落地址",
      "出租人姓名及证件号（或出租单位名称及统一社会信用代码）",
      "租赁起止时间"
    ],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "房屋出租人（房东） / 住房租赁企业或中介签约平台",
    acquisitionChannelZh:
      "从签约租赁平台、中介APP或向房东索取真实有效的住房租赁合同/协议副本（专项附加扣除不普遍要求租金发票）",
    recipientOrRetentionZh: "官方个税渠道填报字段；住房租赁合同或协议由本人留存备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh:
      "核对租赁合同起止月份、出租方信息，并确认本人及配偶在主要工作城市无自有住房且未申领房贷扣除",
    sourceIds: ["S02", "S04"]
  },
  {
    requirementId: "ev-continuing-education",
    category: "continuing_education",
    titleZh: "学籍信息或《国家职业资格目录》内职业资格证书",
    filingFieldsZh: [
      "学历继续教育阶段与起止时间",
      "或职业资格证书名称、编号、发证机关及发证（批准）时间"
    ],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "境内高等院校继续教育部门 / 人社部门或相关行业国家职业资格发证机关",
    acquisitionChannelZh:
      "学历继续教育核对学校学籍/学信网记录；职业资格通过发证机关或人社部国家职业资格目录官方渠道核验证书编号与发证日期",
    recipientOrRetentionZh: "官方个税渠道填报字段；职业资格相关证书等资料由本人留存备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh: "核验证书是否属于《国家职业资格目录》且发证（批准）日期在目标所得年度内",
    sourceIds: ["S02", "S04"]
  },
  {
    requirementId: "ev-serious-illness",
    category: "serious_illness_medical",
    titleZh: "医保年度费用汇总清单及医药收费与医保报销票据",
    filingFieldsZh: [
      "患者姓名、证件号及关系",
      "与基本医保相关的医药费用总金额",
      "医保目录范围内个人负担的自付金额"
    ],
    evidenceNature: "retain_for_audit",
    isStatutoryRequirement: true,
    issuerZh: "国家医疗保障局（国家医保服务平台） / 就诊医疗机构",
    acquisitionChannelZh:
      "登录“国家医保服务平台”APP → 首页【年度费用汇总查询】（代家人查需先绑亲情账户），并保存医院收费及医保结算票据",
    recipientOrRetentionZh:
      "次年3月1日至6月30日在“个人所得税”APP办理汇算清缴填报；结算票据原件/复印件或医保年度清单由本人留存备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度法定汇算清缴期结束之日",
    defaultNextActionZh:
      "打开国家医保服务平台APP查询目标年度符合大病医疗个税抵扣政策的目录内自付金额",
    sourceIds: ["S02", "S04", "S13"]
  },
  {
    requirementId: "ev-personal-pension",
    category: "personal_pension",
    titleZh: "个人养老金信息管理服务平台出具的缴费扣除凭证",
    filingFieldsZh: [
      "凭证编码/一站式缴存记录",
      "缴存年度/月份",
      "实际缴存金额",
      "申报方式（扣缴单位/年度自行）"
    ],
    evidenceNature: "submit_or_verify",
    isStatutoryRequirement: true,
    issuerZh: "个人养老金信息管理服务平台（人社部） / 个人养老金资金账户开户商业银行",
    acquisitionChannelZh:
      "优先使用“个人所得税”APP【个人养老金扣除管理 → 一站式申报（免下载凭证）】；或登录国家社会保险公共服务平台、掌上12333、电子社保卡下载月度/年度PDF凭证",
    recipientOrRetentionZh:
      "在个税APP确认后推送扣缴单位（月度凭证）或选择年度自行申报，并妥善保存涉税资料",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度汇算清缴期结束之日",
    defaultNextActionZh:
      "在个税APP使用“一站式申报”查询本人目标年度实际缴存金额（每月8日起可查上月数据）",
    sourceIds: ["S08", "S09", "S14", "S16"]
  },
  {
    requirementId: "ev-tax-health-insurance",
    category: "tax_health_insurance",
    titleZh: "注明“税优识别码”的商业健康保险保单凭证及缴费发票",
    filingFieldsZh: ["税优识别码", "保险公司及产品名称", "年度保费金额", "保单生效日期"],
    evidenceNature: "submit_or_verify",
    isStatutoryRequirement: true,
    issuerZh: "承保人身保险公司（经商业健康保险信息平台校验下发识别码）",
    acquisitionChannelZh:
      "登录承保保险公司官方APP、官网或联系客服下载电子保单与发票，核对保单右上角/正文是否印有18位数字“税优识别码”",
    recipientOrRetentionZh:
      "预扣预缴时向扣缴单位提供保单凭证；汇算清缴自行填报时在官方系统录入税优识别码并留存保单与发票备查",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度汇算清缴期结束之日",
    defaultNextActionZh: "打开电子保单确认印有“税优识别码”（普通百万医疗险无此码则不可税前扣除）",
    sourceIds: ["S10", "S11", "S14"]
  },
  {
    requirementId: "ev-public-donation",
    category: "public_donation",
    titleZh: "财政部门监制的公益事业捐赠票据及《公益慈善事业捐赠扣除明细表》",
    filingFieldsZh: [
      "受赠单位名称及统一社会信用代码",
      "捐赠票据号码",
      "捐赠金额",
      "扣除比例（30%或100%）"
    ],
    evidenceNature: "submit_or_verify",
    isStatutoryRequirement: true,
    issuerZh: "依法取得公益性捐赠税前扣除资格的境内公益性社会组织或县级以上国家机关",
    acquisitionChannelZh:
      "在公益平台“我的捐赠/电子票据”申请开具或联系受赠基金会索取财政监制公益事业捐赠票据（普通支付截图不可长期替代票据）；单位统一组织捐赠可向单位索取汇总票据及员工明细单",
    recipientOrRetentionZh:
      "通过单位扣除时提供捐赠票据复印件；申报时一并报送《个人所得税公益慈善事业捐赠扣除明细表》，本人留存捐赠票据五年",
    retentionRuleZh: "捐赠票据及汇算资料留存五年",
    retentionStartEventZh: "对应所得年度汇算清缴期结束之日",
    defaultNextActionZh:
      "向受赠公益机构索取正式公益事业捐赠票据，核对票据抬头、金额与受赠方税前扣除资格",
    sourceIds: ["S12", "S14"]
  },
  {
    requirementId: "ev-payroll-deductions",
    category: "payroll_deductions",
    titleZh: "工资薪金扣缴明细、社保公积金个人缴费记录及年金扣缴记录",
    filingFieldsZh: [
      "基本养老保险",
      "基本医疗保险",
      "失业保险",
      "住房公积金",
      "企业年金/职业年金个人缴费"
    ],
    evidenceNature: "reconcile_record",
    isStatutoryRequirement: false,
    issuerZh: "任职受雇扣缴单位 / 各地社保经办机构与住房公积金中心",
    acquisitionChannelZh:
      "在“个人所得税”APP【收入纳税明细查询】对比单位工资条、电子社保卡及各地公积金APP个人实缴记录",
    recipientOrRetentionZh:
      "核对预填记录；如有漏报先联系扣缴单位薪酬人事部门核实更正，切勿将已扣金额重复填入其他扣除",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度汇算清缴期结束之日",
    defaultNextActionZh: "在个税APP查阅本年收入纳税明细，确认三险一金与年金已由单位准确申报",
    sourceIds: ["S01", "S14"]
  },
  {
    requirementId: "ev-annual-bonus",
    category: "annual_bonus",
    titleZh: "全年一次性奖金发放明细与个税预扣申报记录",
    filingFieldsZh: [
      "奖金发放单位",
      "实际取得年月",
      "税前奖金金额",
      "当前扣缴采用的计税方式及已预缴税额"
    ],
    evidenceNature: "reconcile_record",
    isStatutoryRequirement: false,
    issuerZh: "任职受雇扣缴单位 / 个人所得税APP收入纳税明细",
    acquisitionChannelZh:
      "通过公司薪资单及“个人所得税”APP【收入纳税明细查询 → 工资薪金/全年一次性奖金】核对奖金归属年度、金额与是否已用过单独计税",
    recipientOrRetentionZh: "在年度汇算清缴申报界面通过“奖金计税方式选择”对比确认最优合法计税方式",
    retentionRuleZh: FIVE_YEAR_RETENTION_RULE_ZH,
    retentionStartEventZh: "对应所得年度汇算清缴期结束之日",
    defaultNextActionZh:
      "在个税APP确认年终奖实际入账所属纳税年度、单笔税前金额及本年是否仅使用一次单独计税",
    sourceIds: ["S06", "S07", "S14"]
  }
];
