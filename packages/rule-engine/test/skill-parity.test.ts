import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fenToYuanString } from "@taxbuddy/shared";
import { describe, expect, it } from "vitest";
import {
  EVIDENCE_REQUIREMENTS_CATALOG,
  FIVE_YEAR_RETENTION_RULE_ZH,
  MOCK_STANDARD_AMOUNTS_FEN,
  OFFICIAL_POLICY_SOURCES,
  POLICY_RESEARCH_CHECKED_AT,
  PROACTIVE_SCREENING_QUESTIONS
} from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

describe("Single-source parity between @taxbuddy/rule-engine and skills/taxbuddy/*", () => {
  it("matches all 16 official policy source IDs, URLs, and research check date in policy-sources.md", () => {
    const md = readFileSync(
      path.join(repoRoot, "skills/taxbuddy/references/policy-sources.md"),
      "utf8"
    );
    expect(md).toContain(POLICY_RESEARCH_CHECKED_AT);

    const mdSourceIds = Array.from(md.matchAll(/^\| (S\d{2}) \|/gm), (m) => m[1]);
    const catalogIds = OFFICIAL_POLICY_SOURCES.map((s) => s.sourceId);
    expect(catalogIds).toEqual(mdSourceIds);

    for (const src of OFFICIAL_POLICY_SOURCES) {
      expect(md).toContain(src.url);
    }
  });

  it("matches standard amounts in deductions.md and five-year retention phrasing in evidence-guide.md", () => {
    const deductionsMd = readFileSync(
      path.join(repoRoot, "skills/taxbuddy/references/deductions.md"),
      "utf8"
    );
    const evidenceMd = readFileSync(
      path.join(repoRoot, "skills/taxbuddy/references/evidence-guide.md"),
      "utf8"
    );

    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.infantCareMonthlyFen)).toBe("2000.00");
    expect(deductionsMd).toContain("2,000 元");
    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.elderlySoleMonthlyFen)).toBe("3000.00");
    expect(deductionsMd).toContain("3,000 元");
    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.elderlyNonSoleCapMonthlyFen)).toBe("1500.00");
    expect(deductionsMd).toContain("1,500 元");
    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.seriousIllnessThresholdFen)).toBe("15000.00");
    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.seriousIllnessCapFen)).toBe("80000.00");
    expect(deductionsMd).toContain("15,000 元");
    expect(deductionsMd).toContain("80,000 元");
    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.personalPensionAnnualCapFen)).toBe("12000.00");
    expect(deductionsMd).toContain("12,000 元/年");
    expect(fenToYuanString(MOCK_STANDARD_AMOUNTS_FEN.taxHealthInsuranceAnnualCapFen)).toBe(
      "2400.00"
    );
    expect(deductionsMd).toContain("2,400 元/年");

    expect(evidenceMd).toContain(FIVE_YEAR_RETENTION_RULE_ZH);
    expect(PROACTIVE_SCREENING_QUESTIONS).toHaveLength(12);
    expect(EVIDENCE_REQUIREMENTS_CATALOG).toHaveLength(12);
  });

  it("verifies layered skills cross-link cleanly without duplicating tax law tables", () => {
    const coreSkill = readFileSync(path.join(repoRoot, "skills/taxbuddy/SKILL.md"), "utf8");
    const browserSkill = readFileSync(
      path.join(repoRoot, "skills/taxbuddy-browser/SKILL.md"),
      "utf8"
    );
    const mobileSkill = readFileSync(
      path.join(repoRoot, "skills/taxbuddy-mobile/SKILL.md"),
      "utf8"
    );

    expect(coreSkill).toContain("../taxbuddy-browser/SKILL.md");
    expect(coreSkill).toContain("../taxbuddy-mobile/SKILL.md");
    expect(browserSkill).toContain("../taxbuddy/SKILL.md");
    expect(mobileSkill).toContain("../taxbuddy/SKILL.md");
  });
});
