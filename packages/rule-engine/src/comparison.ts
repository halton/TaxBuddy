import { fenToYuanString, maxFen, multiplyFenByBasisPoints, yuanToFen } from "@taxbuddy/shared";
import {
  unwrapKnownFact,
  type BonusComparisonResult,
  type BonusTaxElection,
  type DeductionEligibility,
  type ParentalSplitMode,
  type ResidentStatus,
  type TaxProfile
} from "@taxbuddy/tax-domain";
import { MOCK_STANDARD_AMOUNTS_FEN } from "./catalog.js";

export interface TaxBracket {
  readonly level: number;
  readonly upperAnnualFen: bigint | null;
  readonly rateBps: number;
  readonly annualQuickDeductionFen: bigint;
  readonly monthlyQuickDeductionFen: bigint;
}

export const COMPREHENSIVE_INCOME_BRACKETS: readonly TaxBracket[] = [
  {
    level: 1,
    upperAnnualFen: yuanToFen("36000.00"),
    rateBps: 300,
    annualQuickDeductionFen: 0n,
    monthlyQuickDeductionFen: 0n
  },
  {
    level: 2,
    upperAnnualFen: yuanToFen("144000.00"),
    rateBps: 1000,
    annualQuickDeductionFen: yuanToFen("2520.00"),
    monthlyQuickDeductionFen: yuanToFen("210.00")
  },
  {
    level: 3,
    upperAnnualFen: yuanToFen("300000.00"),
    rateBps: 2000,
    annualQuickDeductionFen: yuanToFen("16920.00"),
    monthlyQuickDeductionFen: yuanToFen("1410.00")
  },
  {
    level: 4,
    upperAnnualFen: yuanToFen("420000.00"),
    rateBps: 2500,
    annualQuickDeductionFen: yuanToFen("31920.00"),
    monthlyQuickDeductionFen: yuanToFen("2660.00")
  },
  {
    level: 5,
    upperAnnualFen: yuanToFen("660000.00"),
    rateBps: 3000,
    annualQuickDeductionFen: yuanToFen("52920.00"),
    monthlyQuickDeductionFen: yuanToFen("4410.00")
  },
  {
    level: 6,
    upperAnnualFen: yuanToFen("960000.00"),
    rateBps: 3500,
    annualQuickDeductionFen: yuanToFen("85920.00"),
    monthlyQuickDeductionFen: yuanToFen("7160.00")
  },
  {
    level: 7,
    upperAnnualFen: null,
    rateBps: 4500,
    annualQuickDeductionFen: yuanToFen("181920.00"),
    monthlyQuickDeductionFen: yuanToFen("15160.00")
  }
];

function selectBracketByAnnualEquivalentFen(amountFen: bigint): TaxBracket {
  for (const bracket of COMPREHENSIVE_INCOME_BRACKETS) {
    if (bracket.upperAnnualFen === null || amountFen <= bracket.upperAnnualFen) {
      return bracket;
    }
  }
  return COMPREHENSIVE_INCOME_BRACKETS[COMPREHENSIVE_INCOME_BRACKETS.length - 1]!;
}

export function computeAnnualComprehensiveTaxFen(rawTaxableFen: bigint): bigint {
  const taxableFen = maxFen(rawTaxableFen, 0n);
  if (taxableFen === 0n) {
    return 0n;
  }
  const bracket = selectBracketByAnnualEquivalentFen(taxableFen);
  return maxFen(
    multiplyFenByBasisPoints(taxableFen, bracket.rateBps) - bracket.annualQuickDeductionFen,
    0n
  );
}

export interface SeparateBonusTaxComputation {
  readonly taxFen: bigint;
  readonly bracket: TaxBracket;
  readonly cliffWarningZh?: string;
}

/**
 * Computes separate annual one-off bonus tax using exact integer fen without pre-rounding B/12.
 * Note: B/12 <= monthlyCap is algebraically identical to B <= 12 * monthlyCap (= upperAnnualFen).
 */
export function computeSeparateAnnualBonusTax(bonusFen: bigint): SeparateBonusTaxComputation {
  const clamped = maxFen(bonusFen, 0n);
  if (clamped === 0n) {
    return { taxFen: 0n, bracket: COMPREHENSIVE_INCOME_BRACKETS[0]! };
  }
  const bracket = selectBracketByAnnualEquivalentFen(clamped);
  const taxFen = maxFen(
    multiplyFenByBasisPoints(clamped, bracket.rateBps) - bracket.monthlyQuickDeductionFen,
    0n
  );

  // Detect if bonus sits just above a previous bracket boundary where net after-tax bonus is lower than at the boundary
  let cliffWarningZh: string | undefined;
  if (bracket.level > 1) {
    const prevBracket = COMPREHENSIVE_INCOME_BRACKETS[bracket.level - 2]!;
    if (prevBracket.upperAnnualFen !== null) {
      const boundaryFen = prevBracket.upperAnnualFen;
      const boundaryTaxFen =
        multiplyFenByBasisPoints(boundaryFen, prevBracket.rateBps) -
        prevBracket.monthlyQuickDeductionFen;
      const netAtBoundary = boundaryFen - boundaryTaxFen;
      const netCurrent = clamped - taxFen;
      if (netCurrent < netAtBoundary) {
        cliffWarningZh = `注意：当前奖金 ${fenToYuanString(clamped)} 元刚跨过 ${fenToYuanString(boundaryFen)} 元计税档界，单独计税税额由档界处的 ${fenToYuanString(boundaryTaxFen)} 元跳升至 ${fenToYuanString(taxFen)} 元（仅作税率档界提示，切勿事后伪造拆分或隐瞒已发收入）。`;
      }
    }
  }

  return { taxFen, bracket, cliffWarningZh };
}

export interface CompareAnnualBonusInput {
  readonly taxYear: number;
  readonly filingYear?: number;
  readonly residentStatus?: ResidentStatus;
  readonly comprehensiveIncomeYuan?: string;
  readonly annualDeductionsYuan?: string;
  readonly bonusIncomeYuan?: string;
  readonly bonusQualifies?: boolean;
  readonly bonusCount?: number;
  readonly alreadyUsedSeparateBonusTax?: boolean;
  readonly hasDonationAllocation?: boolean;
  readonly prepaidTaxYuan?: string;
}

export function compareAnnualBonusScenarios(input: CompareAnnualBonusInput): BonusComparisonResult {
  const sourceIds = ["S01", "S06", "S07", "S12", "S15"];
  const resident = input.residentStatus ?? "resident";

  if (resident === "nonresident") {
    return {
      comparisonStatus: "requires_professional_review",
      taxYear: input.taxYear,
      reasonCode: "nonresident_bonus_rule_differs",
      explanationZh:
        "非居民个人奖金计税适用非居民专门规定，不适用居民个人并入/单独二选一汇算比较。",
      missingFacts: [],
      sourceIds
    };
  }

  if (resident === "unknown") {
    return {
      comparisonStatus: "insufficient_information",
      taxYear: input.taxYear,
      reasonCode: "resident_status_unknown",
      explanationZh: "需先确认纳税年度中国税收居民身份后再比较全年一次性奖金方案。",
      missingFacts: ["person.residentStatus"],
      sourceIds
    };
  }

  if (input.hasDonationAllocation) {
    return {
      comparisonStatus: "requires_professional_review",
      taxYear: input.taxYear,
      reasonCode: "donation_allocation_not_supported_by_simplified_formula",
      explanationZh:
        "单独计税的全年一次性奖金涉及公益慈善捐赠扣除时需比照分类所得规定专门核定（财税2019年第99号），不使用无捐赠简化比较公式。",
      missingFacts: [],
      sourceIds
    };
  }

  if (input.taxYear >= 2028) {
    return {
      comparisonStatus: "blocked",
      taxYear: input.taxYear,
      reasonCode: "separate_bonus_policy_requires_reverification_after_2027",
      explanationZh:
        "财政部、税务总局公告2023年第30号明确延续实施至2027年12月31日；对2028及以后实际取得的奖金，必须核验新延续文件后方可启用单独计税比较。",
      missingFacts: [],
      sourceIds
    };
  }

  if (input.bonusQualifies === false) {
    return {
      comparisonStatus: "blocked",
      taxYear: input.taxYear,
      reasonCode: "non_qualifying_bonus_must_merge",
      explanationZh:
        "半年奖、季度奖、加班奖、考勤奖等普通奖金不属于符合规定的全年一次性奖金，应按规定并入综合所得计税。",
      missingFacts: [],
      sourceIds
    };
  }

  if (
    input.alreadyUsedSeparateBonusTax === true ||
    (input.bonusCount !== undefined && input.bonusCount > 1)
  ) {
    return {
      comparisonStatus: "requires_professional_review",
      taxYear: input.taxYear,
      reasonCode: "separate_bonus_once_per_year_limit",
      explanationZh:
        "在一个纳税年度内，对每一个纳税人全年一次性奖金单独计税办法只允许采用一次；存在多笔奖金或已用过一次时需逐笔核对官方记录后再选择哪一笔适用。",
      missingFacts: [],
      sourceIds
    };
  }

  const missingFacts: string[] = [];
  if (input.comprehensiveIncomeYuan === undefined) {
    missingFacts.push("employment.annualComprehensiveIncomeYuan");
  }
  if (input.bonusIncomeYuan === undefined) {
    missingFacts.push("employment.annualBonusYuan");
  }
  if (input.annualDeductionsYuan === undefined) {
    missingFacts.push("annualDeductionsYuan");
  }

  if (missingFacts.length > 0) {
    return {
      comparisonStatus: "insufficient_information",
      taxYear: input.taxYear,
      reasonCode: "missing_bonus_comparison_inputs",
      explanationZh:
        "缺少全年综合所得收入额、可用扣除总额或全年一次性奖金税前金额，暂无法精确对比两种方案。",
      missingFacts,
      sourceIds
    };
  }

  const wFen = yuanToFen(input.comprehensiveIncomeYuan!);
  const dFen = yuanToFen(input.annualDeductionsYuan!);
  const bFen = yuanToFen(input.bonusIncomeYuan!);
  const prepaidFen = input.prepaidTaxYuan !== undefined ? yuanToFen(input.prepaidTaxYuan) : null;

  // Separate scenario: T(max(W - D, 0)) + M(B)
  const sepCompBaseFen = maxFen(wFen - dFen, 0n);
  const sepCompTaxFen = computeAnnualComprehensiveTaxFen(sepCompBaseFen);
  const sepBonusCalc = computeSeparateAnnualBonusTax(bFen);
  const separateTotalFen = sepCompTaxFen + sepBonusCalc.taxFen;

  // Merged scenario: T(max(W + B - D, 0)) — preserves negative (W - D) so unused deductions absorb B!
  const mergedBaseFen = maxFen(wFen + bFen - dFen, 0n);
  const mergedCompTaxFen = computeAnnualComprehensiveTaxFen(mergedBaseFen);
  const mergedTotalFen = mergedCompTaxFen;

  const lowerTaxOption: BonusTaxElection =
    separateTotalFen === mergedTotalFen
      ? "equal"
      : separateTotalFen < mergedTotalFen
        ? "separate"
        : "merged";

  const diffFen =
    separateTotalFen >= mergedTotalFen
      ? separateTotalFen - mergedTotalFen
      : mergedTotalFen - separateTotalFen;

  return {
    comparisonStatus: "compared",
    taxYear: input.taxYear,
    filingYear: input.filingYear,
    separateScenario: {
      scenarioId: "bonus-separate",
      labelZh: "全年一次性奖金单独计税",
      election: "separate",
      comprehensiveIncomeYuan: fenToYuanString(wFen),
      bonusIncomeYuan: fenToYuanString(bFen),
      annualDeductionsYuan: fenToYuanString(dFen),
      comprehensiveTaxableBaseYuan: fenToYuanString(sepCompBaseFen),
      comprehensiveTaxYuan: fenToYuanString(sepCompTaxFen),
      bonusTaxYuan: fenToYuanString(sepBonusCalc.taxFen),
      totalAnnualTaxYuan: fenToYuanString(separateTotalFen),
      estimatedBalanceAfterPrepaidYuan:
        prepaidFen !== null ? fenToYuanString(separateTotalFen - prepaidFen) : null
    },
    mergedScenario: {
      scenarioId: "bonus-merged",
      labelZh: "全年一次性奖金并入当年综合所得计税",
      election: "merged",
      comprehensiveIncomeYuan: fenToYuanString(wFen),
      bonusIncomeYuan: fenToYuanString(bFen),
      annualDeductionsYuan: fenToYuanString(dFen),
      comprehensiveTaxableBaseYuan: fenToYuanString(mergedBaseFen),
      comprehensiveTaxYuan: fenToYuanString(mergedCompTaxFen),
      bonusTaxYuan: "0.00",
      totalAnnualTaxYuan: fenToYuanString(mergedTotalFen),
      estimatedBalanceAfterPrepaidYuan:
        prepaidFen !== null ? fenToYuanString(mergedTotalFen - prepaidFen) : null
    },
    lowerTaxOption,
    differenceYuan: fenToYuanString(diffFen),
    crossedBonusCliffWarningZh: sepBonusCalc.cliffWarningZh,
    assumptionsZh: [
      "基于居民个人单笔合格全年一次性奖金、无特殊减免税及捐赠跨类分摊的准备性估算。",
      "比较对象为全年总应纳税额，不直接等同于最终退税额；退补税需核对全年全部已预缴税额。"
    ],
    sourceIds
  };
}

export function computeTotalAllowableDeductionsFen(
  profile: TaxProfile,
  candidates: readonly DeductionEligibility[]
): bigint {
  let totalFen = MOCK_STANDARD_AMOUNTS_FEN.annualBasicDeductionFen; // 60,000 yuan basic deduction
  const payrollStr = unwrapKnownFact(profile.employment?.annualPayrollDeductionsYuan);
  if (payrollStr) {
    totalFen += maxFen(yuanToFen(payrollStr), 0n);
  }
  for (const c of candidates) {
    if (
      c.status === "possibly_eligible" &&
      c.category !== "payroll_deductions" &&
      c.category !== "annual_bonus"
    ) {
      totalFen += yuanToFen(c.possibleAnnualDeductionYuan);
    }
  }
  return totalFen;
}

export function compareAnnualBonusFromProfile(
  profile: TaxProfile,
  candidates: readonly DeductionEligibility[]
): BonusComparisonResult | undefined {
  const emp = profile.employment;
  if (!emp || emp.annualBonusYuan === undefined) {
    return undefined;
  }

  const receiptYear = unwrapKnownFact(emp.annualBonusReceiptYear) ?? profile.taxYear;
  const totalDeductionsFen = computeTotalAllowableDeductionsFen(profile, candidates);

  return compareAnnualBonusScenarios({
    taxYear: receiptYear,
    filingYear: profile.filingYear,
    residentStatus: profile.person.residentStatus,
    comprehensiveIncomeYuan: unwrapKnownFact(emp.annualComprehensiveIncomeYuan),
    annualDeductionsYuan: fenToYuanString(totalDeductionsFen),
    bonusIncomeYuan: unwrapKnownFact(emp.annualBonusYuan),
    bonusQualifies: unwrapKnownFact(emp.annualBonusQualifies),
    bonusCount: unwrapKnownFact(emp.annualBonusCount),
    alreadyUsedSeparateBonusTax: unwrapKnownFact(emp.alreadyUsedSeparateBonusTax),
    hasDonationAllocation: unwrapKnownFact(emp.hasDonationOnSeparateBonus),
    prepaidTaxYuan: unwrapKnownFact(emp.prepaidTaxYuan)
  });
}

export interface HouseholdCombinedOption {
  readonly optionId: string;
  readonly userChildSplit: Exclude<ParentalSplitMode, "unknown">;
  readonly userBonusElection: "separate" | "merged";
  readonly userTaxYuan: string;
  readonly spouseTaxYuan: string;
  readonly householdCombinedTaxYuan: string;
}

export interface CompareHouseholdCombinedInput {
  readonly userComprehensiveIncomeYuan: string;
  readonly userBaseDeductionsExclChildYuan: string;
  readonly userBonusYuan: string;
  readonly spouseComprehensiveIncomeYuan: string;
  readonly spouseBaseDeductionsExclChildYuan: string;
  readonly totalChildEducationPoolYuan: string;
  readonly currentSplitLockedForWithholding?: boolean;
  readonly lockedUserChildSplit?: Exclude<ParentalSplitMode, "unknown">;
}

export interface HouseholdCombinedComparisonOutput {
  readonly baselineOption: HouseholdCombinedOption;
  readonly bestLegalOption: HouseholdCombinedOption;
  readonly netCombinedTaxDifferenceYuan: string;
  readonly evaluatedOptions: readonly HouseholdCombinedOption[];
}

/**
 * Evaluates joint (parentalSplit, userBonusElection) tuples on one unified baseline
 * so spousal allocation differences and bonus election differences are NEVER double-counted.
 */
export function compareHouseholdCombinedOptions(
  input: CompareHouseholdCombinedInput
): HouseholdCombinedComparisonOutput {
  const userWFen = yuanToFen(input.userComprehensiveIncomeYuan);
  const userBaseDFen = yuanToFen(input.userBaseDeductionsExclChildYuan);
  const userBFen = yuanToFen(input.userBonusYuan);
  const spouseWFen = yuanToFen(input.spouseComprehensiveIncomeYuan);
  const spouseBaseDFen = yuanToFen(input.spouseBaseDeductionsExclChildYuan);
  const poolFen = yuanToFen(input.totalChildEducationPoolYuan);

  const splits: readonly Exclude<ParentalSplitMode, "unknown">[] =
    input.currentSplitLockedForWithholding && input.lockedUserChildSplit
      ? [input.lockedUserChildSplit]
      : ["full_100", "half_50", "none_0"];

  const elections: readonly ("separate" | "merged")[] = ["separate", "merged"];
  const evaluatedOptions: HouseholdCombinedOption[] = [];

  for (const split of splits) {
    const userShareBps = split === "full_100" ? 10000n : split === "half_50" ? 5000n : 0n;
    const userChildFen = (poolFen * userShareBps) / 10000n;
    const spouseChildFen = poolFen - userChildFen;

    const spouseTaxFen = computeAnnualComprehensiveTaxFen(
      spouseWFen - (spouseBaseDFen + spouseChildFen)
    );
    const userTotalDFen = userBaseDFen + userChildFen;

    for (const election of elections) {
      const userTaxFen =
        election === "separate"
          ? computeAnnualComprehensiveTaxFen(userWFen - userTotalDFen) +
            computeSeparateAnnualBonusTax(userBFen).taxFen
          : computeAnnualComprehensiveTaxFen(userWFen + userBFen - userTotalDFen);

      const combinedFen = userTaxFen + spouseTaxFen;
      evaluatedOptions.push({
        optionId: `${split}-${election}`,
        userChildSplit: split,
        userBonusElection: election,
        userTaxYuan: fenToYuanString(userTaxFen),
        spouseTaxYuan: fenToYuanString(spouseTaxFen),
        householdCombinedTaxYuan: fenToYuanString(combinedFen)
      });
    }
  }

  const baselineOption = evaluatedOptions[0]!;
  let bestLegalOption = baselineOption;
  for (const opt of evaluatedOptions) {
    if (
      yuanToFen(opt.householdCombinedTaxYuan) < yuanToFen(bestLegalOption.householdCombinedTaxYuan)
    ) {
      bestLegalOption = opt;
    }
  }

  const netDiffFen =
    yuanToFen(baselineOption.householdCombinedTaxYuan) -
    yuanToFen(bestLegalOption.householdCombinedTaxYuan);

  return {
    baselineOption,
    bestLegalOption,
    netCombinedTaxDifferenceYuan: fenToYuanString(netDiffFen),
    evaluatedOptions
  };
}
