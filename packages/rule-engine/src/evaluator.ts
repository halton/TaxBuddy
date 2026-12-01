import { fenToYuanString, maxFen, minFen, yuanToFen } from "@taxbuddy/shared";
import {
  unwrapKnownFact,
  type DeductionCategory,
  type DeductionEligibility,
  type EvidenceChecklistItem,
  type EvidenceStatus,
  type ParentalSplitMode,
  type RuleSet,
  type TaxProfile
} from "@taxbuddy/tax-domain";
import {
  CATEGORY_LABELS_ZH,
  EVIDENCE_REQUIREMENTS_CATALOG,
  MOCK_RULESET_2026,
  MOCK_STANDARD_AMOUNTS_FEN
} from "./catalog.js";

export interface InfantChildMonthSplit {
  readonly infantMonths: number;
  readonly childEduMonths: number;
}

/**
 * Computes non-overlapping months in `taxYear` for a child's `birthYearMonth` ("YYYY-MM").
 * Per STA Announcement 2022 No.7 Art.3:
 * - Infant care (<3): birth month through month BEFORE turning 3.
 * - Child education (>=3): month turning 3 through December (when in preschool/full-time education).
 */
export function computeInfantAndChildEduMonths(
  birthYearMonth: string,
  taxYear: number
): InfantChildMonthSplit {
  const parts = birthYearMonth.split("-");
  const birthYear = Number(parts[0]);
  const birthMonth = Number(parts[1]);
  if (
    !Number.isInteger(birthYear) ||
    !Number.isInteger(birthMonth) ||
    birthMonth < 1 ||
    birthMonth > 12
  ) {
    return { infantMonths: 0, childEduMonths: 0 };
  }

  let infantMonths = 0;
  let childEduMonths = 0;

  for (let month = 1; month <= 12; month += 1) {
    const monthsSinceBirth = (taxYear - birthYear) * 12 + (month - birthMonth);
    if (monthsSinceBirth < 0) {
      continue;
    }
    if (monthsSinceBirth < 36) {
      infantMonths += 1;
    } else {
      childEduMonths += 1;
    }
  }

  return { infantMonths, childEduMonths };
}

function splitFactorBps(mode: ParentalSplitMode): number | null {
  switch (mode) {
    case "full_100":
      return 10000;
    case "half_50":
      return 5000;
    case "none_0":
      return 0;
    case "unknown":
      return null;
  }
}

function getClaimedInfo(
  profile: TaxProfile,
  category: DeductionCategory
): {
  readonly claimedYuan: string | null;
  readonly claimedFen: bigint | null;
  readonly locked: boolean;
} {
  const found = profile.alreadyClaimed.find((item) => item.category === category);
  if (!found) {
    return { claimedYuan: null, claimedFen: null, locked: false };
  }
  const val = unwrapKnownFact(found.claimedAmountYuan);
  if (val === undefined) {
    return { claimedYuan: null, claimedFen: null, locked: found.annualAllocationLocked };
  }
  const fen = yuanToFen(val);
  return {
    claimedYuan: fenToYuanString(fen),
    claimedFen: fen,
    locked: found.annualAllocationLocked
  };
}

function getEvidenceStatus(profile: TaxProfile, category: DeductionCategory): EvidenceStatus {
  const ev = profile.evidence.find(
    (item) => item.category === category && item.taxYear === profile.taxYear
  );
  return ev?.status ?? "not_requested";
}

function computeUnclaimedYuan(possibleFen: bigint, claimedFen: bigint | null): string | null {
  if (claimedFen === null) {
    return null;
  }
  return fenToYuanString(maxFen(possibleFen - claimedFen, 0n));
}

export interface RuleEvaluationOutput {
  readonly ruleSetVersion: string;
  readonly candidates: DeductionEligibility[];
  readonly evidenceChecklist: EvidenceChecklistItem[];
  readonly globalLimitationsZh: string[];
}

export function evaluateTaxProfile(
  profile: TaxProfile,
  ruleSet: RuleSet = MOCK_RULESET_2026
): RuleEvaluationOutput {
  const candidates: DeductionEligibility[] = [];
  const globalLimitationsZh: string[] = [];
  const isMock = ruleSet.reviewStatus === "mock";

  if (profile.person.residentStatus === "nonresident") {
    globalLimitationsZh.push(
      "非居民个人不适用居民个人综合所得年度汇算及常规专项附加扣除口径，已标记需专业复核。"
    );
  } else if (profile.person.residentStatus === "unknown") {
    globalLimitationsZh.push("税收居民身份尚未确认，所有资格结论均保持待补充状态。");
  }

  const findRule = (category: DeductionCategory) => {
    const rule = ruleSet.rules.find((r) => r.category === category);
    if (!rule) {
      throw new Error(`Missing rule definition for category: ${category}`);
    }
    return rule;
  };

  const makeResult = (
    category: DeductionCategory,
    params: {
      status: DeductionEligibility["status"];
      reasonCode: string;
      explanationZh: string;
      eligibleMonths: number;
      allocationSummaryZh: string;
      possibleFen: bigint;
      missingFacts: string[];
      incompatibleCategories?: DeductionCategory[];
    }
  ): DeductionEligibility => {
    const rule = findRule(category);
    const yearSupported = rule.applicableTaxYears.includes(profile.taxYear);
    let finalStatus = params.status;
    let finalReason = params.reasonCode;
    let finalExplanation = params.explanationZh;
    const missing = [...params.missingFacts];

    if (!yearSupported) {
      finalStatus = "requires_professional_review";
      finalReason = "UNSUPPORTED_TAX_YEAR";
      finalExplanation = `当前规则集（${ruleSet.ruleSetVersion}）未覆盖 ${profile.taxYear} 所得年度，需另行核对当年有效政策。`;
    } else if (profile.person.residentStatus === "nonresident") {
      finalStatus = "requires_professional_review";
      finalReason = "NONRESIDENT_REQUIRES_REVIEW";
      finalExplanation = "非居民个人计税与扣除规则不同，需按非居民规定核实。";
    } else if (profile.person.residentStatus === "unknown" && finalStatus === "possibly_eligible") {
      finalStatus = "insufficient_information";
      finalReason = "RESIDENT_STATUS_UNKNOWN";
      missing.push("person.residentStatus");
    }

    const claimed = getClaimedInfo(profile, category);
    const possibleFen = finalStatus === "not_eligible" ? 0n : params.possibleFen;
    let overclaimNote = "";
    if (claimed.claimedFen !== null && claimed.claimedFen > possibleFen && possibleFen > 0n) {
      finalStatus = "requires_professional_review";
      finalReason = "POTENTIAL_DUPLICATE_OR_OVERCLAIM";
      overclaimNote = `（注意：已申报金额 ${claimed.claimedYuan} 元高于当前测算上限 ${fenToYuanString(possibleFen)} 元，请排查换工作或多处重复申报）`;
    }

    return {
      category,
      titleZh: CATEGORY_LABELS_ZH[category],
      taxYear: profile.taxYear,
      jurisdiction: "CN",
      ruleId: rule.ruleId,
      ruleSetVersion: ruleSet.ruleSetVersion,
      ruleReviewStatus: rule.reviewStatus,
      sourceIds: [...rule.sourceIds],
      status: finalStatus,
      reasonCode: finalReason,
      explanationZh: `${finalExplanation}${overclaimNote}`,
      eligibleMonths: finalStatus === "not_eligible" ? 0 : params.eligibleMonths,
      allocationSummaryZh: params.allocationSummaryZh,
      possibleAnnualDeductionYuan: fenToYuanString(possibleFen),
      alreadyClaimedDeductionYuan: claimed.claimedYuan,
      unclaimedAmountToVerifyYuan: computeUnclaimedYuan(possibleFen, claimed.claimedFen),
      missingFacts: missing,
      incompatibleCategories: params.incompatibleCategories ?? [...rule.incompatibleWith],
      evidenceStatus: getEvidenceStatus(profile, category),
      isMockDetermination: isMock
    };
  };

  const children = profile.household?.children ?? [];

  // 1. Infant care (<3) & 2. Child education (>=3)
  if (children.length > 0) {
    let totalInfantMonths = 0;
    let totalInfantFen = 0n;
    const infantMissing: string[] = [];

    let totalChildEduMonths = 0;
    let totalChildEduFen = 0n;
    const childEduMissing: string[] = [];
    let anyChildOver3 = false;
    let anyChildUnder3 = false;

    for (const child of children) {
      const { infantMonths, childEduMonths } = computeInfantAndChildEduMonths(
        child.birthYearMonth,
        profile.taxYear
      );
      const bps = splitFactorBps(child.parentalSplit);

      if (infantMonths > 0) {
        anyChildUnder3 = true;
        totalInfantMonths = Math.max(totalInfantMonths, infantMonths);
        if (bps === null) {
          infantMissing.push(`children[${child.childId}].parentalSplit`);
        } else {
          totalInfantFen +=
            (MOCK_STANDARD_AMOUNTS_FEN.infantCareMonthlyFen * BigInt(infantMonths) * BigInt(bps)) /
            10000n;
        }
      }

      if (childEduMonths > 0) {
        anyChildOver3 = true;
        const inEdu = unwrapKnownFact(child.inFullTimeEducation);
        if (inEdu === undefined) {
          childEduMissing.push(`children[${child.childId}].inFullTimeEducation`);
        } else if (inEdu) {
          totalChildEduMonths = Math.max(totalChildEduMonths, childEduMonths);
          if (bps === null) {
            childEduMissing.push(`children[${child.childId}].parentalSplit`);
          } else {
            totalChildEduFen +=
              (MOCK_STANDARD_AMOUNTS_FEN.childEducationMonthlyFen *
                BigInt(childEduMonths) *
                BigInt(bps)) /
              10000n;
          }
        }
      }
    }

    if (anyChildUnder3) {
      candidates.push(
        makeResult("infant_care", {
          status: infantMissing.length > 0 ? "insufficient_information" : "possibly_eligible",
          reasonCode:
            infantMissing.length > 0 ? "MISSING_INFANT_SPLIT" : "MOCK_INFANT_CARE_MATCHED",
          explanationZh:
            infantMissing.length > 0
              ? "存在未满3周岁婴幼儿月份，但尚未确认父母分配比例（100%或50%）。"
              : "按出生当月至满3周岁前一月计算婴幼儿照护定额（与满3岁当月起的子女教育自动衔接不重叠）。",
          eligibleMonths: totalInfantMonths,
          allocationSummaryZh:
            infantMissing.length > 0 ? "父母分配比例待确认" : "按已选父母比例计算",
          possibleFen: totalInfantFen,
          missingFacts: infantMissing
        })
      );
    }

    if (anyChildOver3) {
      const allExplicitlyNotInEdu =
        childEduMissing.length === 0 && totalChildEduMonths === 0 && totalChildEduFen === 0n;
      candidates.push(
        makeResult("child_education", {
          status: allExplicitlyNotInEdu
            ? "not_eligible"
            : childEduMissing.length > 0
              ? "insufficient_information"
              : "possibly_eligible",
          reasonCode: allExplicitlyNotInEdu
            ? "NOT_IN_FULLTIME_EDUCATION"
            : childEduMissing.length > 0
              ? "MISSING_CHILD_EDU_FACTS"
              : "MOCK_CHILD_EDU_MATCHED",
          explanationZh: allExplicitlyNotInEdu
            ? "年满3周岁子女未处于学前教育或全日制学历教育阶段，不符合子女教育扣除条件。"
            : childEduMissing.length > 0
              ? "需补充确认子女全日制就读状态及父母扣除分配比例。"
              : "按年满3周岁当月起或全日制学历教育在读月份计算子女教育定额。",
          eligibleMonths: totalChildEduMonths,
          allocationSummaryZh:
            childEduMissing.length > 0 ? "父母分配比例待确认" : "按已选父母比例计算",
          possibleFen: totalChildEduFen,
          missingFacts: childEduMissing
        })
      );
    }
  }

  // 3. Elderly support
  const supportsInLawsOnly = unwrapKnownFact(profile.household?.supportsInLawsOnly);
  const hasElderly = unwrapKnownFact(profile.household?.hasQualifyingElderlyParentOver60);
  if (supportsInLawsOnly === true && hasElderly !== true) {
    candidates.push(
      makeResult("elderly_support", {
        status: "not_eligible",
        reasonCode: "IN_LAWS_NOT_ELIGIBLE",
        explanationZh:
          "赡养岳父岳母或公婆不属于本人赡养老人扣除范围（应由配偶一方作为其本人父母申报）。",
        eligibleMonths: 0,
        allocationSummaryZh: "不适用",
        possibleFen: 0n,
        missingFacts: []
      })
    );
  } else if (
    profile.household?.hasQualifyingElderlyParentOver60 !== undefined &&
    hasElderly !== false
  ) {
    const missing: string[] = [];
    if (hasElderly === undefined) {
      missing.push("household.hasQualifyingElderlyParentOver60");
    }
    const onlyChild = unwrapKnownFact(profile.person.onlyChild);
    const months = unwrapKnownFact(profile.household.elderlyEligibleMonths) ?? 12;
    if (unwrapKnownFact(profile.household.elderlyEligibleMonths) === undefined) {
      missing.push("household.elderlyEligibleMonths");
    }

    if (onlyChild === undefined) {
      missing.push("person.onlyChild");
      candidates.push(
        makeResult("elderly_support", {
          status: "insufficient_information",
          reasonCode: "MISSING_ONLY_CHILD_STATUS",
          explanationZh: "需确认是否为独生子女以及本年被赡养人年满60周岁的有效月份。",
          eligibleMonths: months,
          allocationSummaryZh: "独生/非独生分摊待确认",
          possibleFen: 0n,
          missingFacts: missing
        })
      );
    } else if (onlyChild) {
      const possibleFen = MOCK_STANDARD_AMOUNTS_FEN.elderlySoleMonthlyFen * BigInt(months);
      candidates.push(
        makeResult("elderly_support", {
          status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
          reasonCode:
            missing.length > 0 ? "MISSING_ELDERLY_MONTHS" : "MOCK_ELDERLY_SOLE_CHILD_MATCHED",
          explanationZh: "独生子女赡养年满60周岁父母，按每月3,000元定额计算（不按父母人数翻倍）。",
          eligibleMonths: months,
          allocationSummaryZh: "独生子女 100%（3,000元/月）",
          possibleFen,
          missingFacts: missing
        })
      );
    } else {
      const shareStr = unwrapKnownFact(profile.household.elderlyMonthlyShareYuan);
      const allocMode = profile.household.elderlySiblingAllocationMode ?? "unknown";
      if (!shareStr) {
        missing.push("household.elderlyMonthlyShareYuan");
      }
      if (allocMode === "unknown") {
        missing.push("household.elderlySiblingAllocationMode");
      }
      const shareFen = shareStr ? yuanToFen(shareStr) : 0n;
      if (shareFen > MOCK_STANDARD_AMOUNTS_FEN.elderlyNonSoleCapMonthlyFen) {
        candidates.push(
          makeResult("elderly_support", {
            status: "not_eligible",
            reasonCode: "NON_SOLE_SHARE_EXCEEDS_CAP",
            explanationZh: `非独生子女每人每月分摊额度不得超过1,500元（当前填写 ${shareStr} 元超限）。`,
            eligibleMonths: 0,
            allocationSummaryZh: "分摊超限",
            possibleFen: 0n,
            missingFacts: []
          })
        );
      } else {
        candidates.push(
          makeResult("elderly_support", {
            status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
            reasonCode:
              missing.length > 0 ? "MISSING_NON_SOLE_ALLOCATION" : "MOCK_ELDERLY_SHARED_MATCHED",
            explanationZh:
              "非独生子女与兄弟姐妹分摊每月3,000元额度，每人每月不超过1,500元（约定或指定分摊需留存书面协议）。",
            eligibleMonths: months,
            allocationSummaryZh: shareStr
              ? `非独生分摊（${allocMode}，${shareStr}元/月）`
              : "非独生分摊额度待确认",
            possibleFen: shareFen * BigInt(months),
            missingFacts: missing
          })
        );
      }
    }
  }

  // 4 & 5. Housing Loan Interest vs Housing Rent (including mutual exclusion check!)
  const hasLoanFact = profile.household?.hasFirstHomeLoanInterest;
  const hasLoan = unwrapKnownFact(hasLoanFact);
  const rentsFact = profile.household?.rentsInPrimaryWorkCity;
  const rents = unwrapKnownFact(rentsFact);
  const spouseClaimsLoan = unwrapKnownFact(profile.household?.spouseClaimsHousingLoan) === true;
  const spouseClaimsRent = unwrapKnownFact(profile.household?.spouseClaimsHousingRent) === true;

  const bothLoanAndRentConflict =
    (hasLoan === true && (rents === true || spouseClaimsRent)) ||
    (rents === true && (hasLoan === true || spouseClaimsLoan));

  if (hasLoanFact !== undefined && hasLoan !== false) {
    const missing: string[] = [];
    if (hasLoan === undefined) {
      missing.push("household.hasFirstHomeLoanInterest");
    }
    const priorMonths = unwrapKnownFact(profile.household?.housingLoanPriorMonthsUsed) ?? 0;
    const reqMonths = unwrapKnownFact(profile.household?.housingLoanEligibleMonths) ?? 12;
    if (unwrapKnownFact(profile.household?.housingLoanEligibleMonths) === undefined) {
      missing.push("household.housingLoanEligibleMonths");
    }

    const remainingCapMonths = Math.max(
      MOCK_STANDARD_AMOUNTS_FEN.housingLoanMaxMonths - priorMonths,
      0
    );
    const effectiveMonths = Math.min(reqMonths, remainingCapMonths);

    if (remainingCapMonths === 0) {
      candidates.push(
        makeResult("housing_loan_interest", {
          status: "not_eligible",
          reasonCode: "HOUSING_LOAN_MAX_240_EXCEEDED",
          explanationZh: "首套住房贷款利息累计扣除已满240个月上限，不可继续享受。",
          eligibleMonths: 0,
          allocationSummaryZh: "已满240个月上限",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else if (bothLoanAndRentConflict) {
      candidates.push(
        makeResult("housing_loan_interest", {
          status: "requires_professional_review",
          reasonCode: "MUTUALLY_EXCLUSIVE_LOAN_AND_RENT",
          explanationZh:
            "纳税人及其配偶在同一纳税年度内不得同时分别享受住房贷款利息与住房租金扣除，需先择一确认。",
          eligibleMonths: effectiveMonths,
          allocationSummaryZh: "与住房租金冲突待择一",
          possibleFen: MOCK_STANDARD_AMOUNTS_FEN.housingLoanMonthlyFen * BigInt(effectiveMonths),
          missingFacts: ["resolve_housing_loan_vs_rent_choice"]
        })
      );
    } else {
      candidates.push(
        makeResult("housing_loan_interest", {
          status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
          reasonCode:
            missing.length > 0 ? "MISSING_HOUSING_LOAN_FACTS" : "MOCK_HOUSING_LOAN_MATCHED",
          explanationZh: "符合首套住房贷款利率认定的贷款利息支出，按每月1,000元定额准备。",
          eligibleMonths: effectiveMonths,
          allocationSummaryZh: "夫妻约定一方100%（或婚前各自首套各50%）",
          possibleFen: MOCK_STANDARD_AMOUNTS_FEN.housingLoanMonthlyFen * BigInt(effectiveMonths),
          missingFacts: missing
        })
      );
    }
  }

  if (rentsFact !== undefined && rents !== false) {
    const missing: string[] = [];
    if (rents === undefined) {
      missing.push("household.rentsInPrimaryWorkCity");
    }
    const ownsLocal = unwrapKnownFact(profile.household?.ownsHomeInPrimaryWorkCity);
    const spouseOwnsLocal = unwrapKnownFact(profile.household?.spouseOwnsHomeInWorkCity);
    const sameWorkCity = unwrapKnownFact(profile.household?.spouseSameWorkCity);
    const isSignatory = unwrapKnownFact(profile.household?.isLeaseSignatory);
    const tier = profile.household?.rentCityTier ?? "unknown";
    const months = unwrapKnownFact(profile.household?.rentEligibleMonths) ?? 12;

    if (ownsLocal === true || spouseOwnsLocal === true) {
      candidates.push(
        makeResult("housing_rent", {
          status: "not_eligible",
          reasonCode: "OWNS_HOME_IN_PRIMARY_WORK_CITY",
          explanationZh: "本人或配偶在主要工作城市拥有自有住房，不符合住房租金扣除条件。",
          eligibleMonths: 0,
          allocationSummaryZh: "主要工作城市有自有住房",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else if (sameWorkCity === true && spouseClaimsRent) {
      candidates.push(
        makeResult("housing_rent", {
          status: "not_eligible",
          reasonCode: "SPOUSE_ALREADY_CLAIMS_SAME_CITY_RENT",
          explanationZh: "夫妻双方主要工作城市相同的，只能由一方扣除住房租金支出。",
          eligibleMonths: 0,
          allocationSummaryZh: "同城配偶已申报租金",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else if (isSignatory === false) {
      candidates.push(
        makeResult("housing_rent", {
          status: "not_eligible",
          reasonCode: "NOT_LEASE_SIGNATORY",
          explanationZh: "住房租金支出应由签订租赁住房合同的承租人扣除。",
          eligibleMonths: 0,
          allocationSummaryZh: "非租赁合同承租人",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else {
      if (ownsLocal === undefined) missing.push("household.ownsHomeInPrimaryWorkCity");
      if (isSignatory === undefined) missing.push("household.isLeaseSignatory");
      if (unwrapKnownFact(profile.employment?.primaryWorkCity) === undefined) {
        missing.push("employment.primaryWorkCity");
      }
      if (unwrapKnownFact(profile.household?.rentEligibleMonths) === undefined) {
        missing.push("household.rentEligibleMonths");
      }
      if (tier === "unknown") {
        missing.push("household.rentCityTier");
      }

      const monthlyFen =
        tier === "tier_1500"
          ? MOCK_STANDARD_AMOUNTS_FEN.rentTier1500MonthlyFen
          : tier === "tier_1100"
            ? MOCK_STANDARD_AMOUNTS_FEN.rentTier1100MonthlyFen
            : tier === "tier_800"
              ? MOCK_STANDARD_AMOUNTS_FEN.rentTier800MonthlyFen
              : 0n;

      if (bothLoanAndRentConflict) {
        candidates.push(
          makeResult("housing_rent", {
            status: "requires_professional_review",
            reasonCode: "MUTUALLY_EXCLUSIVE_LOAN_AND_RENT",
            explanationZh:
              "同一纳税年度内本人及配偶不能同时分别享受房贷利息与住房租金扣除，需先择一。",
            eligibleMonths: months,
            allocationSummaryZh: "与房贷利息冲突待择一",
            possibleFen: monthlyFen * BigInt(months),
            missingFacts: ["resolve_housing_loan_vs_rent_choice", ...missing]
          })
        );
      } else {
        candidates.push(
          makeResult("housing_rent", {
            status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
            reasonCode: missing.length > 0 ? "MISSING_RENT_FACTS" : "MOCK_HOUSING_RENT_MATCHED",
            explanationZh:
              missing.length > 0
                ? "需补充主要工作城市无房确认、城市档次、承租人身份及实际租赁月数。"
                : "主要工作城市无自有住房且本人签约承租，按城市档次定额准备。",
            eligibleMonths: months,
            allocationSummaryZh: "承租人本人 100%",
            possibleFen: monthlyFen * BigInt(months),
            missingFacts: missing
          })
        );
      }
    }
  }

  // 6. Continuing education
  const hasAcademic = unwrapKnownFact(profile.person.hasAcademicContinuingEducation);
  const hasVoc = unwrapKnownFact(profile.person.hasVocationalCertificateInYear);
  if (
    (profile.person.hasAcademicContinuingEducation !== undefined && hasAcademic !== false) ||
    (profile.person.hasVocationalCertificateInYear !== undefined && hasVoc !== false)
  ) {
    const missing: string[] = [];
    let possibleFen = 0n;
    let months = 0;
    let vocRejected = false;

    if (hasAcademic === true) {
      const prior = unwrapKnownFact(profile.person.academicContinuingEduPriorMonths) ?? 0;
      const req = unwrapKnownFact(profile.person.academicContinuingEduMonths);
      if (req === undefined) {
        missing.push("person.academicContinuingEduMonths");
      } else {
        const remaining = Math.max(
          MOCK_STANDARD_AMOUNTS_FEN.academicContinuingEduMaxMonths - prior,
          0
        );
        months = Math.min(req, remaining);
        possibleFen += MOCK_STANDARD_AMOUNTS_FEN.academicContinuingEduMonthlyFen * BigInt(months);
      }
    } else if (profile.person.hasAcademicContinuingEducation?.state === "unknown") {
      missing.push("person.hasAcademicContinuingEducation");
    }

    if (hasVoc === true) {
      const inCatalog = unwrapKnownFact(profile.person.vocationalCertInNationalCatalog);
      if (inCatalog === undefined) {
        missing.push("person.vocationalCertInNationalCatalog");
      } else if (!inCatalog) {
        vocRejected = true;
      } else {
        possibleFen += MOCK_STANDARD_AMOUNTS_FEN.vocationalCertAnnualFen;
      }
    } else if (profile.person.hasVocationalCertificateInYear?.state === "unknown") {
      missing.push("person.hasVocationalCertificateInYear");
    }

    const completelyNotEligible = vocRejected && hasAcademic !== true && missing.length === 0;
    candidates.push(
      makeResult("continuing_education", {
        status: completelyNotEligible
          ? "not_eligible"
          : missing.length > 0
            ? "insufficient_information"
            : "possibly_eligible",
        reasonCode: completelyNotEligible
          ? "CERT_NOT_IN_NATIONAL_CATALOG"
          : missing.length > 0
            ? "MISSING_CONTINUING_EDU_FACTS"
            : "MOCK_CONTINUING_EDU_MATCHED",
        explanationZh: completelyNotEligible
          ? "非《国家职业资格目录》内的培训证、结业证或换证不满足职业资格继续教育扣除条件。"
          : "境内学历继续教育400元/月（上限48个月）与目录内新取得职业资格证书当年3,600元可按规叠加。",
        eligibleMonths: months,
        allocationSummaryZh: "本人申报",
        possibleFen,
        missingFacts: missing
      })
    );
  }

  // 7. Serious illness medical (per patient threshold & cap; annual reconciliation only)
  const medRecords = profile.household?.medicalRecords ?? [];
  if (medRecords.length > 0) {
    const missing: string[] = [];
    let totalDeductibleFen = 0n;
    let onlyIneligibleParents = true;

    for (const rec of medRecords) {
      if (rec.relation === "parent_ineligible") {
        continue;
      }
      onlyIneligibleParents = false;
      const oopStr = unwrapKnownFact(rec.eligibleCatalogOutOfPocketYuan);
      if (oopStr === undefined) {
        missing.push(`medicalRecords[${rec.patientId}].eligibleCatalogOutOfPocketYuan`);
      } else {
        const oopFen = yuanToFen(oopStr);
        const overThreshold = maxFen(
          oopFen - MOCK_STANDARD_AMOUNTS_FEN.seriousIllnessThresholdFen,
          0n
        );
        const patientDeductible = minFen(
          overThreshold,
          MOCK_STANDARD_AMOUNTS_FEN.seriousIllnessCapFen
        );
        totalDeductibleFen += patientDeductible;
      }
    }

    if (onlyIneligibleParents) {
      candidates.push(
        makeResult("serious_illness_medical", {
          status: "not_eligible",
          reasonCode: "PARENTS_NOT_ELIGIBLE_FOR_CHILD_MEDICAL",
          explanationZh:
            "大病医疗仅限本人、配偶或未成年子女；父母的医药费用不能由子女申报大病医疗扣除。",
          eligibleMonths: 0,
          allocationSummaryZh: "不适用",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else if (missing.length === 0 && totalDeductibleFen === 0n) {
      candidates.push(
        makeResult("serious_illness_medical", {
          status: "not_eligible",
          reasonCode: "BELOW_15000_THRESHOLD",
          explanationZh:
            "单人医保目录内个人自付累计未超过15,000元起付线，不可扣除（多患者不合并计算起付线）。",
          eligibleMonths: 0,
          allocationSummaryZh: "未达起付线",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else {
      const stageNote =
        profile.filingStage === "withholding"
          ? "（提示：大病医疗仅能在次年3月1日至6月30日年度汇算清缴时申报扣除）"
          : "";
      candidates.push(
        makeResult("serious_illness_medical", {
          status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
          reasonCode:
            missing.length > 0 ? "MISSING_MEDICAL_OOP_AMOUNT" : "MOCK_SERIOUS_ILLNESS_MATCHED",
          explanationZh: `按每位合格患者医保目录内个人自付超过15,000元部分在80,000元限额内分别据实计算${stageNote}。`,
          eligibleMonths: 12,
          allocationSummaryZh: "成人可选本人或配偶一方；未成年子女可选父母一方",
          possibleFen: totalDeductibleFen,
          missingFacts: missing
        })
      );
    }
  }

  // 8. Personal pension
  if (profile.person.personalPensionContributionYuan !== undefined) {
    const paidStr = unwrapKnownFact(profile.person.personalPensionContributionYuan);
    if (paidStr === undefined) {
      candidates.push(
        makeResult("personal_pension", {
          status: "insufficient_information",
          reasonCode: "MISSING_PENSION_AMOUNT",
          explanationZh: "需确认本税年向个人养老金资金账户实际缴存金额及信息平台凭证。",
          eligibleMonths: 12,
          allocationSummaryZh: "仅限本人扣除",
          possibleFen: 0n,
          missingFacts: ["person.personalPensionContributionYuan"]
        })
      );
    } else {
      const paidFen = yuanToFen(paidStr);
      const deductibleFen = minFen(
        maxFen(paidFen, 0n),
        MOCK_STANDARD_AMOUNTS_FEN.personalPensionAnnualCapFen
      );
      candidates.push(
        makeResult("personal_pension", {
          status: deductibleFen === 0n ? "not_eligible" : "possibly_eligible",
          reasonCode:
            deductibleFen === 0n ? "ZERO_PENSION_CONTRIBUTION" : "MOCK_PERSONAL_PENSION_MATCHED",
          explanationZh:
            deductibleFen === 0n
              ? "仅开户未实际缴存资金不可扣除。"
              : "个人养老金按本年实际缴存额在12,000元/年限额内扣除（提示：资金封闭运行，未来领取时单独按3%计税）。",
          eligibleMonths: 12,
          allocationSummaryZh: "本人个人养老金账户实缴限额内",
          possibleFen: deductibleFen,
          missingFacts: []
        })
      );
    }
  }

  // 9. Tax-qualified commercial health insurance
  if (
    profile.person.taxHealthInsurancePaidYuan !== undefined ||
    profile.person.hasTaxHealthInsuranceCode !== undefined
  ) {
    const hasCode = unwrapKnownFact(profile.person.hasTaxHealthInsuranceCode);
    const paidStr = unwrapKnownFact(profile.person.taxHealthInsurancePaidYuan);
    const months = unwrapKnownFact(profile.person.taxHealthInsuranceEligibleMonths) ?? 12;
    if (hasCode === false) {
      candidates.push(
        makeResult("tax_health_insurance", {
          status: "not_eligible",
          reasonCode: "MISSING_TAX_PREFERENCE_CODE",
          explanationZh: "未取得“税优识别码”的商业健康保险支出不得在个人所得税前扣除。",
          eligibleMonths: 0,
          allocationSummaryZh: "无税优识别码",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else {
      const missing: string[] = [];
      if (hasCode === undefined) missing.push("person.hasTaxHealthInsuranceCode");
      if (paidStr === undefined) missing.push("person.taxHealthInsurancePaidYuan");
      const paidFen = paidStr ? maxFen(yuanToFen(paidStr), 0n) : 0n;
      const monthlyCapTotal =
        MOCK_STANDARD_AMOUNTS_FEN.taxHealthInsuranceMonthlyCapFen * BigInt(months);
      const deductibleFen = minFen(
        paidFen,
        minFen(monthlyCapTotal, MOCK_STANDARD_AMOUNTS_FEN.taxHealthInsuranceAnnualCapFen)
      );
      candidates.push(
        makeResult("tax_health_insurance", {
          status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
          reasonCode:
            missing.length > 0 ? "MISSING_TAX_HEALTH_FACTS" : "MOCK_TAX_HEALTH_INS_MATCHED",
          explanationZh: "持有效税优识别码的商业健康险保费，在200元/月、2,400元/年限额内扣除。",
          eligibleMonths: months,
          allocationSummaryZh: "投保人本人限额内扣除",
          possibleFen: deductibleFen,
          missingFacts: missing
        })
      );
    }
  }

  // 10. Public-interest donations
  if (
    profile.person.publicDonationPaidYuan !== undefined ||
    profile.person.hasQualifiedDonationReceipt !== undefined
  ) {
    const hasReceipt = unwrapKnownFact(profile.person.hasQualifiedDonationReceipt);
    const paidStr = unwrapKnownFact(profile.person.publicDonationPaidYuan);
    if (hasReceipt === false) {
      candidates.push(
        makeResult("public_donation", {
          status: "not_eligible",
          reasonCode: "NO_QUALIFIED_DONATION_RECEIPT",
          explanationZh: "向个人直接转账或无法取得合格公益事业捐赠票据的支出不可税前扣除。",
          eligibleMonths: 0,
          allocationSummaryZh: "无合规捐赠票据",
          possibleFen: 0n,
          missingFacts: []
        })
      );
    } else {
      const missing: string[] = [];
      if (hasReceipt === undefined) missing.push("person.hasQualifiedDonationReceipt");
      if (paidStr === undefined) missing.push("person.publicDonationPaidYuan");
      const paidFen = paidStr ? maxFen(yuanToFen(paidStr), 0n) : 0n;
      candidates.push(
        makeResult("public_donation", {
          status: missing.length > 0 ? "insufficient_information" : "requires_professional_review",
          reasonCode:
            missing.length > 0 ? "MISSING_DONATION_FACTS" : "DONATION_CAP_REQUIRES_TAXBASE_CHECK",
          explanationZh:
            "合格公益捐赠需按当年应纳税所得额30%（或特定全额政策）核定扣除上限，并填报捐赠扣除明细表。",
          eligibleMonths: 12,
          allocationSummaryZh: "按应纳税所得额30%限额核定",
          possibleFen: paidFen,
          missingFacts: missing
        })
      );
    }
  }

  // 11. Payroll deductions reconciliation
  if (profile.employment?.annualPayrollDeductionsYuan !== undefined) {
    const payrollStr = unwrapKnownFact(profile.employment.annualPayrollDeductionsYuan);
    const verified = unwrapKnownFact(profile.employment.payrollDeductionsVerified);
    const missing: string[] = [];
    if (payrollStr === undefined) missing.push("employment.annualPayrollDeductionsYuan");
    if (verified === undefined) missing.push("employment.payrollDeductionsVerified");
    const fen = payrollStr ? maxFen(yuanToFen(payrollStr), 0n) : 0n;
    candidates.push(
      makeResult("payroll_deductions", {
        status: missing.length > 0 ? "insufficient_information" : "possibly_eligible",
        reasonCode: missing.length > 0 ? "PAYROLL_RECONCILIATION_PENDING" : "MOCK_PAYROLL_VERIFIED",
        explanationZh:
          "三险一金与合规企业/职业年金由单位预扣申报，汇算时应核对是否漏报，切勿重复累加。",
        eligibleMonths: 12,
        allocationSummaryZh: "按个人实际合规缴存额核对",
        possibleFen: fen,
        missingFacts: missing
      })
    );
  }

  // Build Evidence Checklist for all relevant (non-not_eligible) categories
  const activeCategories = new Set(
    candidates.filter((c) => c.status !== "not_eligible").map((c) => c.category)
  );
  if (unwrapKnownFact(profile.employment?.annualBonusYuan) !== undefined) {
    activeCategories.add("annual_bonus");
  }

  const evidenceChecklist: EvidenceChecklistItem[] = EVIDENCE_REQUIREMENTS_CATALOG.filter((req) =>
    activeCategories.has(req.category)
  ).map((req) => {
    const status = getEvidenceStatus(profile, req.category);
    const concreteNextActionZh =
      status === "details_checked"
        ? `已核对信息摘要；${req.recipientOrRetentionZh}（${req.retentionRuleZh}）`
        : status === "mismatch"
          ? `材料金额或年度存在不一致：请优先联系${req.issuerZh}核实更正后再填报`
          : req.defaultNextActionZh;

    return {
      ...req,
      taxYear: profile.taxYear,
      status,
      concreteNextActionZh
    };
  });

  return {
    ruleSetVersion: ruleSet.ruleSetVersion,
    candidates,
    evidenceChecklist,
    globalLimitationsZh
  };
}
