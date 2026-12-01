import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fenToYuanString, yuanToFen } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  compareAnnualBonusScenarios,
  compareHouseholdCombinedOptions,
  COMPREHENSIVE_INCOME_BRACKETS,
  computeAnnualComprehensiveTaxFen
} from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

interface BonusFixtureFile {
  cases: Array<{
    id: string;
    taxYear: number;
    filingYear?: number;
    W: string;
    D: string;
    B: string;
    hasDonationAllocation?: boolean;
    expected:
      | {
          separateTotalTax: string;
          mergedTotalTax: string;
          lowerTaxOption: "separate" | "merged" | "equal";
          difference: string;
        }
      | {
          comparisonStatus: "blocked" | "requires_professional_review";
          reason: string;
        };
  }>;
}

describe("@taxbuddy/rule-engine bonus & household comparisons", () => {
  it("reproduces every synthetic fixture case in skills/taxbuddy/references/bonus-cases.json", () => {
    const raw = readFileSync(
      path.join(repoRoot, "skills/taxbuddy/references/bonus-cases.json"),
      "utf8"
    );
    const fixture = JSON.parse(raw) as BonusFixtureFile;
    expect(fixture.cases.length).toBeGreaterThanOrEqual(7);

    for (const item of fixture.cases) {
      const res = compareAnnualBonusScenarios({
        taxYear: item.taxYear,
        filingYear: item.filingYear,
        comprehensiveIncomeYuan: item.W,
        annualDeductionsYuan: item.D,
        bonusIncomeYuan: item.B,
        hasDonationAllocation: item.hasDonationAllocation
      });

      if ("separateTotalTax" in item.expected) {
        expect(res.comparisonStatus).toBe("compared");
        if (res.comparisonStatus !== "compared") continue;
        expect(res.separateScenario.totalAnnualTaxYuan).toBe(item.expected.separateTotalTax);
        expect(res.mergedScenario.totalAnnualTaxYuan).toBe(item.expected.mergedTotalTax);
        expect(res.lowerTaxOption).toBe(item.expected.lowerTaxOption);
        expect(res.differenceYuan).toBe(item.expected.difference);

        if (item.id === "bonus-cliff-one-cent-above") {
          expect(res.crossedBonusCliffWarningZh).toContain("36000.00");
        }
      } else {
        expect(res.comparisonStatus).toBe(item.expected.comparisonStatus);
        if (res.comparisonStatus === "compared") continue;
        expect(res.reasonCode).toBe(item.expected.reason);
      }
    }
  });

  it("matches progressive piecewise calculation at all 18 annual bracket boundaries", () => {
    const caps = COMPREHENSIVE_INCOME_BRACKETS.filter((b) => b.upperAnnualFen !== null).map(
      (b) => b.upperAnnualFen!
    );
    expect(caps).toHaveLength(6);

    const piecewiseTax = (xFen: bigint): bigint => {
      let prev = 0n;
      let totalBpsTimesFen = 0n;
      for (const b of COMPREHENSIVE_INCOME_BRACKETS) {
        if (xFen <= prev) break;
        const upper =
          b.upperAnnualFen === null ? xFen : xFen < b.upperAnnualFen ? xFen : b.upperAnnualFen;
        totalBpsTimesFen += (upper - prev) * BigInt(b.rateBps);
        prev = upper;
      }
      return (totalBpsTimesFen + 5000n) / 10000n;
    };

    for (const cap of caps) {
      for (const delta of [-1n, 0n, 1n]) {
        const candidate = cap + delta;
        expect(computeAnnualComprehensiveTaxFen(candidate)).toBe(piecewiseTax(candidate));
      }
    }
  });

  it("blocks nonresident, non-qualifying ordinary bonuses, and repeated separate bonus usage", () => {
    const nonRes = compareAnnualBonusScenarios({
      taxYear: 2026,
      residentStatus: "nonresident",
      comprehensiveIncomeYuan: "300000.00",
      annualDeductionsYuan: "60000.00",
      bonusIncomeYuan: "36000.00"
    });
    expect(nonRes.comparisonStatus).toBe("requires_professional_review");

    const usedOnce = compareAnnualBonusScenarios({
      taxYear: 2026,
      alreadyUsedSeparateBonusTax: true,
      comprehensiveIncomeYuan: "300000.00",
      annualDeductionsYuan: "60000.00",
      bonusIncomeYuan: "36000.00"
    });
    expect(usedOnce.comparisonStatus).toBe("requires_professional_review");

    const quarterly = compareAnnualBonusScenarios({
      taxYear: 2026,
      bonusQualifies: false,
      comprehensiveIncomeYuan: "300000.00",
      annualDeductionsYuan: "60000.00",
      bonusIncomeYuan: "15000.00"
    });
    expect(quarterly.comparisonStatus).toBe("blocked");
  });

  it("evaluates household child-split and bonus options on a single unified baseline without double-counting", () => {
    const out = compareHouseholdCombinedOptions({
      userComprehensiveIncomeYuan: "320000.00",
      userBaseDeductionsExclChildYuan: "96000.00",
      userBonusYuan: "36000.00",
      spouseComprehensiveIncomeYuan: "140000.00",
      spouseBaseDeductionsExclChildYuan: "72000.00",
      totalChildEducationPoolYuan: "24000.00"
    });

    expect(out.evaluatedOptions).toHaveLength(6);
    const expectedDiffFen =
      yuanToFen(out.baselineOption.householdCombinedTaxYuan) -
      yuanToFen(out.bestLegalOption.householdCombinedTaxYuan);
    expect(out.netCombinedTaxDifferenceYuan).toBe(fenToYuanString(expectedDiffFen));
    expect(out.bestLegalOption.userBonusElection).toBe("separate");
    expect(out.bestLegalOption.userChildSplit).toBe("full_100");

    // When locked during withholding, only the locked split is evaluated
    const locked = compareHouseholdCombinedOptions({
      userComprehensiveIncomeYuan: "320000.00",
      userBaseDeductionsExclChildYuan: "96000.00",
      userBonusYuan: "36000.00",
      spouseComprehensiveIncomeYuan: "140000.00",
      spouseBaseDeductionsExclChildYuan: "72000.00",
      totalChildEducationPoolYuan: "24000.00",
      currentSplitLockedForWithholding: true,
      lockedUserChildSplit: "half_50"
    });
    expect(locked.evaluatedOptions).toHaveLength(2);
    expect(locked.evaluatedOptions.every((o) => o.userChildSplit === "half_50")).toBe(true);
  });
});
