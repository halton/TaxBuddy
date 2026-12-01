import { describe, expect, it } from "vitest";
import {
  knownFact,
  parseTaxProfile,
  skippedFact,
  unknownFact,
  unwrapKnownFact
} from "../src/index.js";

describe("@taxbuddy/tax-domain", () => {
  const validProfile = {
    schemaVersion: "1.0",
    profileId: "profile-demo-01",
    revision: 1,
    taxYear: 2026,
    filingStage: "annual_reconciliation",
    jurisdiction: "CN",
    isSyntheticDemo: true,
    person: {
      displayLabel: "张示例",
      residentStatus: "resident",
      onlyChild: unknownFact<boolean>(),
      hasAcademicContinuingEducation: skippedFact<boolean>()
    },
    household: {
      maritalStatus: "married",
      rentsInPrimaryWorkCity: knownFact(true, "synthetic_fixture"),
      ownsHomeInPrimaryWorkCity: knownFact(false, "synthetic_fixture")
    },
    answers: [
      {
        questionId: "q-housing-rent",
        category: "housing_rent",
        classification: "SENSITIVE",
        answer: knownFact(true, "user_assertion"),
        answeredAt: "2026-03-10T08:00:00.000Z"
      }
    ],
    createdAt: "2026-03-10T08:00:00.000Z",
    updatedAt: "2026-03-10T08:00:00.000Z"
  };

  it("preserves unknown and skipped facts without coercing to false or zero", () => {
    const parsed = parseTaxProfile(validProfile);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.person.onlyChild?.state).toBe("unknown");
    expect(unwrapKnownFact(parsed.value.person.onlyChild)).toBeUndefined();
    expect(parsed.value.person.hasAcademicContinuingEducation?.state).toBe("skipped");
    expect(unwrapKnownFact(parsed.value.household?.rentsInPrimaryWorkCity)).toBe(true);
    expect(unwrapKnownFact(parsed.value.household?.ownsHomeInPrimaryWorkCity)).toBe(false);
  });

  it("rejects unknown schema versions explicitly", () => {
    const res = parseTaxProfile({ ...validProfile, schemaVersion: "2.0" });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNSUPPORTED_SCHEMA_VERSION");
    }
  });

  it("rejects CREDENTIAL classification from entering TaxProfile", () => {
    const res = parseTaxProfile({
      ...validProfile,
      answers: [
        {
          questionId: "q-sms-code",
          classification: "CREDENTIAL",
          answer: knownFact("123456"),
          answeredAt: "2026-03-10T08:00:00.000Z"
        }
      ]
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("SCHEMA_VALIDATION_FAILED");
      expect(res.error.userMessageZh).toContain("凭据");
    }
  });

  it("rejects unknown extra root keys and invalid currency formatting", () => {
    const extraKeyRes = parseTaxProfile({ ...validProfile, unexpectedDomNode: "#form" });
    expect(extraKeyRes.ok).toBe(false);

    const badMoneyRes = parseTaxProfile({
      ...validProfile,
      employment: {
        annualComprehensiveIncomeYuan: knownFact("300000.999")
      }
    });
    expect(badMoneyRes.ok).toBe(false);
  });
});
