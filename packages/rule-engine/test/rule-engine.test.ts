import { knownFact, unknownFact, type TaxProfile } from "@taxbuddy/tax-domain";
import { describe, expect, it } from "vitest";
import { computeInfantAndChildEduMonths, evaluateTaxProfile } from "../src/index.js";

describe("@taxbuddy/rule-engine", () => {
  const makeBaseProfile = (overrides: Partial<TaxProfile> = {}): TaxProfile => ({
    schemaVersion: "1.0",
    profileId: "p-test-01",
    revision: 1,
    taxYear: 2026,
    filingStage: "annual_reconciliation",
    jurisdiction: "CN",
    isSyntheticDemo: true,
    person: {
      displayLabel: "测试用户",
      residentStatus: "resident"
    },
    household: {
      maritalStatus: "married",
      children: [],
      medicalRecords: []
    },
    alreadyClaimed: [],
    answers: [],
    evidence: [],
    createdAt: "2026-03-15T00:00:00.000Z",
    updatedAt: "2026-03-15T00:00:00.000Z",
    ...overrides
  });

  it("transitions cleanly from infant care to child education at age 3 without same-month overlap", () => {
    const split = computeInfantAndChildEduMonths("2023-07", 2026);
    expect(split).toEqual({ infantMonths: 6, childEduMonths: 6 });

    const profile = makeBaseProfile({
      household: {
        maritalStatus: "married",
        children: [
          {
            childId: "c1",
            birthYearMonth: "2023-07",
            inFullTimeEducation: knownFact(true),
            parentalSplit: "full_100"
          }
        ],
        medicalRecords: []
      }
    });

    const out = evaluateTaxProfile(profile);
    const infant = out.candidates.find((c) => c.category === "infant_care");
    const childEdu = out.candidates.find((c) => c.category === "child_education");

    expect(infant?.possibleAnnualDeductionYuan).toBe("12000.00");
    expect(infant?.eligibleMonths).toBe(6);
    expect(childEdu?.possibleAnnualDeductionYuan).toBe("12000.00");
    expect(childEdu?.eligibleMonths).toBe(6);
    expect(infant?.alreadyClaimedDeductionYuan).toBeNull(); // unknown claimed amount is NEVER assumed 0
  });

  it("enforces housing loan vs rent mutual exclusion, local home ownership, and 240-month loan cap", () => {
    const conflictProfile = makeBaseProfile({
      employment: { primaryWorkCity: knownFact("上海市") },
      household: {
        maritalStatus: "married",
        children: [],
        medicalRecords: [],
        hasFirstHomeLoanInterest: knownFact(true),
        housingLoanEligibleMonths: knownFact(12),
        rentsInPrimaryWorkCity: knownFact(true),
        ownsHomeInPrimaryWorkCity: knownFact(false),
        isLeaseSignatory: knownFact(true),
        rentCityTier: "tier_1500",
        rentEligibleMonths: knownFact(12)
      }
    });

    const conflictOut = evaluateTaxProfile(conflictProfile);
    expect(
      conflictOut.candidates.find((c) => c.category === "housing_loan_interest")?.reasonCode
    ).toBe("MUTUALLY_EXCLUSIVE_LOAN_AND_RENT");
    expect(conflictOut.candidates.find((c) => c.category === "housing_rent")?.reasonCode).toBe(
      "MUTUALLY_EXCLUSIVE_LOAN_AND_RENT"
    );

    const localHomeOwner = makeBaseProfile({
      household: {
        maritalStatus: "married",
        children: [],
        medicalRecords: [],
        rentsInPrimaryWorkCity: knownFact(true),
        spouseOwnsHomeInWorkCity: knownFact(true)
      }
    });
    expect(
      evaluateTaxProfile(localHomeOwner).candidates.find((c) => c.category === "housing_rent")
        ?.status
    ).toBe("not_eligible");

    const cappedLoan = makeBaseProfile({
      household: {
        maritalStatus: "single",
        children: [],
        medicalRecords: [],
        hasFirstHomeLoanInterest: knownFact(true),
        housingLoanEligibleMonths: knownFact(12),
        housingLoanPriorMonthsUsed: knownFact(240)
      }
    });
    expect(
      evaluateTaxProfile(cappedLoan).candidates.find((c) => c.category === "housing_loan_interest")
        ?.reasonCode
    ).toBe("HOUSING_LOAN_MAX_240_EXCEEDED");
  });

  it("enforces elderly support in-laws exclusion, non-sole 1500 cap, and duplicate overclaim review", () => {
    const inLaws = makeBaseProfile({
      household: {
        maritalStatus: "married",
        children: [],
        medicalRecords: [],
        supportsInLawsOnly: knownFact(true)
      }
    });
    expect(
      evaluateTaxProfile(inLaws).candidates.find((c) => c.category === "elderly_support")?.status
    ).toBe("not_eligible");

    const overShare = makeBaseProfile({
      person: { displayLabel: "测试", residentStatus: "resident", onlyChild: knownFact(false) },
      household: {
        maritalStatus: "single",
        children: [],
        medicalRecords: [],
        hasQualifyingElderlyParentOver60: knownFact(true),
        elderlyEligibleMonths: knownFact(12),
        elderlySiblingAllocationMode: "agreed_split",
        elderlyMonthlyShareYuan: knownFact("2000.00")
      }
    });
    expect(
      evaluateTaxProfile(overShare).candidates.find((c) => c.category === "elderly_support")
        ?.reasonCode
    ).toBe("NON_SOLE_SHARE_EXCEEDS_CAP");

    const overclaimed = makeBaseProfile({
      person: { displayLabel: "测试", residentStatus: "resident", onlyChild: knownFact(true) },
      household: {
        maritalStatus: "single",
        children: [],
        medicalRecords: [],
        hasQualifyingElderlyParentOver60: knownFact(true),
        elderlyEligibleMonths: knownFact(12)
      },
      alreadyClaimed: [
        {
          category: "elderly_support",
          claimedAmountYuan: knownFact("48000.00"),
          annualAllocationLocked: true
        }
      ]
    });
    expect(
      evaluateTaxProfile(overclaimed).candidates.find((c) => c.category === "elderly_support")
        ?.reasonCode
    ).toBe("POTENTIAL_DUPLICATE_OR_OVERCLAIM");
  });

  it("computes serious illness per patient without pooling and enforces continuing edu / insurance rules", () => {
    const twoPatientsBelowThreshold = makeBaseProfile({
      household: {
        maritalStatus: "married",
        children: [],
        medicalRecords: [
          { patientId: "p1", relation: "self", eligibleCatalogOutOfPocketYuan: knownFact("10000") },
          {
            patientId: "p2",
            relation: "spouse",
            eligibleCatalogOutOfPocketYuan: knownFact("10000")
          }
        ]
      }
    });
    expect(
      evaluateTaxProfile(twoPatientsBelowThreshold).candidates.find(
        (c) => c.category === "serious_illness_medical"
      )?.status
    ).toBe("not_eligible");

    const highMedicalAndEdu = makeBaseProfile({
      person: {
        displayLabel: "测试",
        residentStatus: "resident",
        hasAcademicContinuingEducation: knownFact(true),
        academicContinuingEduMonths: knownFact(12),
        hasVocationalCertificateInYear: knownFact(true),
        vocationalCertInNationalCatalog: knownFact(true),
        hasTaxHealthInsuranceCode: knownFact(false),
        taxHealthInsurancePaidYuan: knownFact("2400.00"),
        personalPensionContributionYuan: unknownFact()
      },
      household: {
        maritalStatus: "married",
        children: [],
        medicalRecords: [
          {
            patientId: "p1",
            relation: "self",
            eligibleCatalogOutOfPocketYuan: knownFact("120000.00")
          }
        ]
      }
    });

    const out = evaluateTaxProfile(highMedicalAndEdu);
    expect(
      out.candidates.find((c) => c.category === "serious_illness_medical")
        ?.possibleAnnualDeductionYuan
    ).toBe("80000.00");
    expect(
      out.candidates.find((c) => c.category === "continuing_education")?.possibleAnnualDeductionYuan
    ).toBe("8400.00");
    expect(out.candidates.find((c) => c.category === "tax_health_insurance")?.status).toBe(
      "not_eligible"
    );
    expect(out.candidates.find((c) => c.category === "personal_pension")?.status).toBe(
      "insufficient_information"
    );
  });
});
