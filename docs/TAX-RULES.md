# Tax Rule Sourcing & Governance

## Policy Research Baseline (`2026-12-01`)

The 16 authoritative policy sources (`S01`–`S16`) in `skills/taxbuddy/references/policy-sources.md` and `packages/rule-engine/src/catalog.ts` were checked against official texts from the National People's Congress, State Council, Ministry of Finance, and State Taxation Administration on **2026-12-01**.

## Governance Lifecycle

Every `TaxRule` and `RuleSet` carries an explicit `PolicyReviewStatus`:

- `mock`: Bundled in P0 (`mock-2026.1`) for demonstration only, visibly stamped with `MOCK DATA — NOT FOR TAX FILING` / `模拟数据，仅用于功能演示，不可用于实际税务申报。`
- `draft`: Work-in-progress rule definition awaiting verification.
- `research_verified`: Official document text checked for preparation guidance, **not** approved for automated live execution.
- `reviewed_for_execution`: Professionally reviewed, regression-tested rule set required before any future `live` `FilingPlan` validation can pass.
- `retired`: Superseded or expired rule (for example, Article 2 of `国税发〔2005〕9号` repealed from 2019, or separate bonus taxation after `2027-12-31` unless extended by a new announcement).

## Key Safeguards Implemented

- Exact non-overlapping age-3 month transition between Infant Care (`birthMonth` to `turn3Month - 1`) and Child Education (`turn3Month` onward).
- Mutual exclusion between Housing Loan Interest and Housing Rent across the taxpayer and spouse within a tax year.
- Per-patient `15,000` threshold and `80,000` cap for Serious Illness Medical (never pooling family bills before subtracting `15,000`).
- Exact integer-fen (`bigint`) arithmetic for Annual One-Off Bonus separate vs. merged comparisons, including `36,000.00` / `36,000.01` cliff warnings and `2028` policy-expiry blocking.
