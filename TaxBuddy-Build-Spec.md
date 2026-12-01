# TaxBuddy · 抵税棒棒棒

> 该抵的，一个都别漏。  
> Your AI buddy for smarter tax deductions.

## Objective

Build a compliance-first prototype of **TaxBuddy / 抵税棒棒棒**, an AI assistant that proactively helps users in China discover legitimately available Individual Income Tax deductions, prepare evidence, compare lawful tax-treatment options, and avoid missed deductions.

The product goal is **lawful, fully supported deductions and lower tax among applicable alternatives**, not the largest invented deduction or a guaranteed refund. Distinguish a deduction from taxable income, a tax reduction/credit, a tax-treatment election, and a refund of prepaid tax.

The first usable application should be an **Edge/Chrome Manifest V3 browser extension** operating against a local synthetic tax-form fixture. The intended later experience assists users while they operate the official Natural Person Electronic Tax Service website themselves.

However, TaxBuddy must be architected as a reusable tax automation platform rather than a browser-extension-only product.

The architecture must support three product modes from one shared core:

1. **TaxBuddy Skill**
   - Usable from general-purpose AI agents and coding agents.
   - Examples include Claude Code, Microsoft Copilot/Cowork-style agents, WorkBuddy, and other agent hosts.

2. **Browser Extension**
   - Edge/Chrome Manifest V3 extension.
   - Assists users on supported tax filing webpages.
   - AI capabilities use BYOK, Bring Your Own Key.
   - Also supports a deterministic Local Rules Mode without an AI key.

3. **Connected Mobile Automation**
   - Future Android/iOS automation through a local connector.
   - The architecture, contracts, and mock driver should exist from the beginning.
   - Real mobile filing automation is not required for the first MVP.

Do **not** build three independent products.

Build:

**one TaxBuddy Core → one canonical FilingPlan → multiple adapters/execution drivers.**

---

# Scope, Policy Baseline, and Release Gates

The initial audience is resident individuals preparing ordinary mainland China employment-related comprehensive income, with progressive screening for common deductions. Establish the income tax year and filing stage first; do not infer tax residence from citizenship.

| Area | P0 required | Later / separately gated |
| --- | --- | --- |
| Policy knowledge | Source-backed Chinese deduction screening, evidence guidance, bonus comparison requirements, and dated research references | Professionally reviewed, versioned rules approved for real filing |
| Browser | Local synthetic fixture only; no official-site permissions, inspection, or writes | Narrow, reviewed official-site adapter after policy, privacy, compatibility, and security gates |
| Calculations | Deterministic synthetic acceptance scenarios; explain assumptions and distinguish preparation estimates from validated filing results | Live eligibility and exact tax computations only for supported, reviewed rules |
| AI | First-class no-key questionnaire; MockAIProvider; one explicitly named real provider if BYOK is advertised as functional | Other provider implementations and arbitrary endpoints |
| Evidence | Itemized checklist, retrieval guidance, user-confirmed metadata, and redacted export | Local document parsing/OCR or original-file handling after separate privacy and capability review |
| Mobile | In-process synthetic driver and connector contracts, without a listener or device access | Authenticated local companion and actual Android/iOS control |
| Submission | User guidance only; no final-submit executor | Separate product decision and review, never a hidden MVP flag |

This specification and the project skill are preparation artifacts, not evidence that an application, a reviewed tax engine, or an official execution adapter already exists.

## Research baseline

The official policy research was checked on **2026-12-01**. Maintain the detailed Chinese guidance in:

- [Official source register and validity boundaries](skills/taxbuddy/references/policy-sources.md)
- [Deduction screening questions and constraints](skills/taxbuddy/references/deductions.md)
- [Annual bonus comparison and lawful optimization](skills/taxbuddy/references/bonus-and-optimization.md)
- [Evidence acquisition and filing guidance](skills/taxbuddy/references/evidence-guide.md)
- [Synthetic bonus acceptance cases](skills/taxbuddy/references/bonus-cases.json)

The source register identifies official issuers, document numbers, URLs, applicable provisions, effective-date boundaries, and superseded provisions. `research_verified` does not mean `reviewed_for_execution`. Recheck amendments for the selected tax year before real use; do not extend temporary policies by assumption.

Where scope statements elsewhere describe official-site or mobile behavior, they are future design requirements, not additional P0 permissions.

---

# Product Principles

## 1. Compliance first

TaxBuddy should help users correctly claim deductions for which they are legitimately eligible.

Never:

- encourage tax evasion
- fabricate eligibility
- fabricate supporting evidence
- invent tax regulations
- represent uncertain tax advice as authoritative

## 2. Authoritative rules, not model memory

Chinese tax policy must live in a deterministic, versioned rule layer.

Every production rule must contain before execution approval:

- tax year
- jurisdiction
- rule ID
- effective date
- source
- source URL/reference
- rule version
- structured conditions
- tests
- review status, reviewer metadata, and supersession relationships

LLM output is never itself a tax rule.

## 3. Platform-independent planning

TaxBuddy Core should first determine:

- what the user may qualify for
- what information is missing
- what evidence may be required
- what information should be entered
- why the information is needed

This produces a canonical `FilingPlan`.

Platform-specific drivers determine **how** the plan is carried out.

For example:

```text
TaxBuddy Core
     ↓
FilingPlan
     ↓
+--------------------+
| Browser Driver     |
| Android Driver     |
| iOS Driver         |
| Agent/Skill Output |
+--------------------+
```

The rule engine must not know anything about DOM selectors, Android resource IDs, iOS accessibility IDs, or Appium selectors.

## 4. Human confirmation

Separate actions into different risk levels.

Preparation can be automated locally. Reading sensitive page data requires scoped consent; it is not automatically low risk.

Any driver-mediated form write requires user confirmation. Official-site reads and writes are unavailable in P0.

Final submission must remain separately gated and disabled in the first MVP.

## 5. Local first

TaxBuddy processes extremely sensitive information.

Require explicit defaults for:

- local processing
- local storage
- minimal collection
- minimal retention
- redacted logging
- explicit AI-provider boundaries

## 6. Fail closed

If TaxBuddy cannot confidently determine:

- a tax rule
- a webpage
- a field
- a selector
- a mobile UI element
- a mapping
- an action result

it should stop rather than guess.

## 7. Independent product

TaxBuddy must never imply that it is an official Chinese government or tax-authority product.

---

# Target Architecture

```text
                    TaxBuddy · 抵税棒棒棒
                              |
                +-------------+-------------+
                |       TaxBuddy Core       |
                |                           |
                |  Conversation Engine      |
                |  Structured Tax Profile   |
                |  Versioned Rule Engine    |
                |  Eligibility Engine       |
                |  Filing Plan Generator    |
                |  Evidence / Audit Trail   |
                +-------------+-------------+
                              |
                       FilingPlan
                              |
              Canonical Automation Actions
                              |
       +----------------------+----------------------+
       |                      |                      |
 TaxBuddy Skill        Browser Extension      Mobile Connector
       |                      |                      |
 Claude Code           Edge / Chrome          Android
 Copilot/Cowork        Web Tax Forms          iOS
 WorkBuddy             BYOK                   Appium
 Other agents          Local Rules Mode       UIAutomator/XCUITest
```

The most important architectural rule is:

> **TaxBuddy Core decides what should happen. Platform drivers decide how it happens.**

## Layered Skill–Core–Surface Consistency

Because Web/Extension DOM forms and Mobile App multi-screen wizards have fundamentally different UI interaction models while sharing identical tax policy and planning rules, organize the skill layer into **one shared core skill plus two modality skills**, composed identically in both general agents and TaxBuddy's own surfaces:

1. **Common Core Skill (`skills/taxbuddy/`)**: Platform-neutral tax intake, 7+N deduction screening, bonus/household comparison, evidence acquisition guidance, 5-part preparation report, and semantic `FilingPlan` expectations. Contains all shared `references/*` (`S01–S16`, `bonus-cases.json`, etc.).
2. **Browser + Extension Skill (`skills/taxbuddy-browser/`)**: Composes on top of `taxbuddy`. Defines Web page fingerprint checks, DOM semantic field mapping, side-panel masked diff preview, autosave-safe dry-run, 5-minute bound confirmation, DOM read-back verification, and MV3 service-worker interruption recovery—never duplicating tax rules.
3. **Mobile App + Connector Skill (`skills/taxbuddy-mobile/`)**: Composes on top of `taxbuddy`. Defines mobile multi-screen wizard stacks, `UISnapshot`/Accessibility semantic matching (no pixel-coordinate clicking), scroll/keyboard/native-picker handling, call/lock-screen/app-switch interruption re-verification, P0 `MockMobileAutomationDriver` boundaries, and phone self-guided fallback—never duplicating tax rules.
4. **Runtime & Parity Enforcement**:
   - Deterministic authority stays in `TaxBuddy Core` (Markdown skills never replace the deterministic rule engine, decimal calculator, or execution authorization).
   - `apps/extension` composes `taxbuddy` + `taxbuddy-browser`; `packages/mobile-driver` / `apps/mobile-connector` composes `taxbuddy` + `taxbuddy-mobile`.
   - Unit/CI parity gates fail if source IDs, deduction categories/amounts, evidence items, bonus cases, or surface guardrails diverge across `packages/core`, `apps/extension`, `packages/mobile-driver`, `skills/{taxbuddy,taxbuddy-browser,taxbuddy-mobile}`, and `plugins/taxbuddy/skills/*`.

---

# Repository Structure

Use a **pnpm + Turborepo + TypeScript** monorepo.

```text
taxbuddy/
├── apps/
│   ├── extension/
│   ├── demo-web/
│   └── mobile-connector/
│
├── packages/
│   ├── core/
│   ├── tax-domain/
│   ├── rule-engine/
│   ├── filing-plan/
│   ├── ai-provider/
│   ├── automation-contracts/
│   ├── browser-driver/
│   ├── mobile-driver/
│   ├── privacy/
│   ├── ui/
│   └── shared/
│
├── .github/
│   └── plugin/
│       └── marketplace.json
│
├── .claude-plugin/
│   └── marketplace.json
│
├── plugins/
│   └── taxbuddy/
│       ├── plugin.json                   # Agent Plugins 1.0 manifest
│       ├── .claude-plugin/
│       │   └── plugin.json               # Claude Code plugin manifest
│       └── skills/                       # synced from canonical skills/*
│           ├── taxbuddy/
│           ├── taxbuddy-browser/
│           └── taxbuddy-mobile/
│
├── skills/
│   ├── taxbuddy/                         # common core tax preparation & planning skill
│   │   ├── SKILL.md
│   │   ├── references/
│   │   │   ├── policy-sources.md
│   │   │   ├── deductions.md
│   │   │   ├── bonus-and-optimization.md
│   │   │   ├── bonus-cases.json
│   │   │   └── evidence-guide.md
│   │   └── agents/                       # optional host-specific metadata
│   ├── taxbuddy-browser/                 # browser + MV3 extension UI interaction skill
│   │   └── SKILL.md
│   └── taxbuddy-mobile/                  # mobile app + connector UI interaction skill
│       └── SKILL.md
│
├── docs/
│   ├── PRODUCT.md
│   ├── ARCHITECTURE.md
│   ├── SECURITY.md
│   ├── PRIVACY.md
│   ├── AUTOMATION-SAFETY.md
│   ├── TAX-RULES.md
│   ├── MOBILE-AUTOMATION.md
│   ├── SKILL-ADAPTERS.md
│   └── ROADMAP.md
│
├── assets/
│   ├── logo.svg
│   ├── logo-mark.svg
│   ├── logo-horizontal.svg
│   ├── favicon.svg
│   └── brand.md
│
├── README.md
├── README.zh-CN.md
├── CONTRIBUTING.md
├── SECURITY.md
├── LICENSE
└── .env.example
```

---

# Canonical Domain Model

Create strongly typed, versioned TypeScript models.

At minimum include:

```text
TaxProfile
PersonProfile
HouseholdProfile
EmploymentProfile

DeductionCategory
DeductionCandidate
DeductionEligibility
EvidenceRequirement

TaxRule
TaxRuleSource
TaxYear
RuleSet
PolicyReviewStatus
DeductionScreeningQuestion
DeductionOpportunity
TaxComputationScenario
BonusTaxElection
EvidenceChecklistItem

FilingPlan
FilingTask
FilingField

AutomationAction
AutomationPlan
ExecutionEvidence
UserConfirmation
ExecutionAuthorization
ConsentRecord

SensitiveDataClassification
```

Every eligibility result must be traceable to:

```text
tax year
jurisdiction
authoritative rule ID
rule version
source URL/reference
effective date
user-provided answers
missing information
evaluation result
explanation
determination status
```

Use determination statuses such as:

```text
eligible
possibly_eligible
not_eligible
insufficient_information
requires_professional_review
```

Do **not** invent Chinese tax policy.

Until executable real rules have been sourced, professionally reviewed, versioned, and tested, use synthetic profiles and explicitly mock rules for execution demos only. The source-backed policy references may support dated, non-executing preparation guidance; do not mislabel genuine policy research as invented mock law or treat research as execution approval.

Every mock rule must prominently contain:

```text
MOCK DATA — NOT FOR TAX FILING
```

---

# Proactive Deduction Discovery

Do not require users to know the names of tax benefits. Ask short Chinese questions in groups of two or three, support `yes / no / unknown / skip`, and follow up only on relevant branches. A conversational UI in Local Rules Mode is a deterministic guided questionnaire, not an implied general-purpose LLM.

Establish:

- Income tax year, actual income receipt year, preparation/withholding/annual-reconciliation stage, and whether the request concerns a correction.
- Resident status and income categories; unsupported nonresident, cross-border, business-income, equity-incentive, severance, and local-relief cases require separate review.
- Already claimed deductions and any spouse, sibling, or other claimant sharing the same entitlement. Unknown previously claimed amounts are not zero.

## Required screening catalog

The amounts below describe the researched baseline, not a substitute for reviewed year-specific rules. Unless otherwise stated, use the increased standards effective from 2023 and preserve prior-year versioning.

| Project | Initial Chinese question | Research baseline / essential checks |
| --- | --- | --- |
| Infant care under 3 | “本税年是否有未满3岁的孩子？” | CNY2,000 per child/month; parents 100%/0% or 50%/50%; birth month through month before age 3. |
| Child education | “是否有年满3岁或正在接受全日制教育的子女？” | CNY2,000 per child/month; eligible stage/months and parental split; transition at age 3 without same-child same-month duplication. |
| Elderly support | “是否赡养年满60岁的父母？是否独生子女？” | CNY3,000/month for only child; otherwise shared CNY3,000 with CNY1,500 individual cap; qualifying relationships, month, and agreement. Not multiplied by number of parents. |
| Housing loan interest | “是否正在偿还符合首套房贷利息扣除条件的贷款？” | CNY1,000/month, at most 240 months; policy qualification, repayment dates, spouse allocation, and prior use. |
| Housing rent | “是否在主要工作城市无自有住房并实际租房？” | CNY1,500/1,100/800 per month by supported city classification; local ownership, spouse/work-city, lessee, and actual lease term. |
| Continuing education | “本税年是否读境内学历继续教育，或新取得符合规定的职业资格？” | CNY400/month for eligible academic education, same qualification at most 48 months; CNY3,600 in qualifying certificate year, not per arbitrary training certificate. |
| Serious illness medical | “本人、配偶或未成年子女是否有较高的医保目录内个人自付费用？” | Per patient: `min(max(eligible annual out-of-pocket − 15000, 0), 80000)`; eligible claimant and records; annual reconciliation only. Not all medical invoices or parents' expenses. |
| Personal pension | “本年度是否向个人养老金资金账户实际缴费？” | Actual eligible contributions up to CNY12,000/year; national tax treatment from 2024; no duplicate claims; deferred taxation and 3% withdrawal tax disclosed. |
| Tax-qualified health insurance | “保单是否具有有效税优识别码，是否实际缴费？” | Qualified expenditure up to CNY2,400/year and CNY200/month subject to period rules; not all commercial insurance, not per-policy multiplication. |
| Public-interest donations | “是否通过合格公益机构或国家机关捐赠，并能取得捐赠票据？” | General 30% taxable-income limit; recipient qualification, timing, receipt, and special full-deduction rules separately checked. |
| Existing payroll deductions | “三险一金、企业/职业年金是否已经正确申报？” | Reconcile employer and official records; do not add employer-funded amounts or duplicate existing deductions. Special annuity limits need separate sourced implementation. |
| Annual one-off bonus | “是否取得全年一次性奖金，有无多笔、跨单位或已用单独计税？” | Not a deduction category: compare lawful tax elections only after qualification/year checks. |

Use the detailed constraints and source IDs from `deductions.md`; the short table must never become a separate contradictory rule implementation.

## Discovery results

For each project record:

```text
initial determination and reason
tax year and eligible months
household allocation and incompatible claims
possible annual deduction
already claimed amount
unclaimed amount to verify
missing facts
evidence status and acquisition task
rule/source references and review status
```

Default research-only screening results to `possibly_eligible` or `insufficient_information`; do not assert execution-ready eligibility without reviewed rules and confirmed facts. Preserve genuine `not_eligible` explanations for clearly inapplicable conditions and `requires_professional_review` for unresolved legal scope.

Separate the annual deduction total from the amount omitted in withholding. Annual reconciliation recomputes the permitted annual total once; it is not an extra copy of deductions already used. Explain that unused special additional deductions do not carry to a later tax year.

---

# Lawful Tax Comparison and Annual Bonus

Optimize **total tax within fully supported legal options**, not refund size or raw deduction totals. Before comparing, display a baseline: current confirmed deduction allocations and tax treatment, annual income amounts, allowable deductions, prepaid tax coverage, and unresolved inputs.

## Annual bonus rules

Under Ministry of Finance / State Taxation Administration Announcement 2023 No.30, qualifying resident annual one-off bonuses may use separate taxation or be included in comprehensive income. The researched extension runs through **2027-12-31**. Block an assumed separate-tax election for 2028 or later until a new applicable source is verified.

Confirm actual receipt year, nature of the bonus, issuing employer(s), number of payments, gross bonus, and prior use of the separate method. The method is available once per taxpayer per tax year, not once per employer. Do not relabel ordinary quarterly/attendance bonuses, fabricate splits, or alter actual receipt dates.

Do not reuse the obsolete low-monthly-salary offset formula from Article 2 of Guo Shui Fa [2005] No.9: the official register marks that article repealed from 2019. Use the current announcement and current table.

For a supported simple resident scenario with no special relief, donation allocation, cross-border credits, or other exclusions:

```text
W = confirmed annual comprehensive income amount excluding the compared bonus
B = qualifying gross bonus
D = permitted annual deduction total, including the CNY60,000 expense deduction
T(x) = annual progressive tax on max(x, 0)
M(B) = B × monthly-converted bracket rate selected using B/12 − monthly quick deduction

Separate total tax = T(W − D) + M(B)
Merged total tax   = T(W + B − D)
```

`W` is not take-home pay. Non-salary comprehensive income needs the statutory income-amount conversion first. Preserve `W − D` before flooring so unused deductions can be absorbed in the merged scenario. Subtract the bonus monthly quick deduction only once; do not multiply monthly tax by 12 or use an annual quick deduction on B.

Use decimal/integer-fen arithmetic. Do not round B/12 before bracket selection. Validate the final rounding behavior against official calculations before release. Tables, explanations, and executable logic must derive from the same reviewed rule artifact.

The two-way comparator must not silently handle unsupported cases. In particular, Announcement 2019 No.99 provides special donation treatment for separately taxed bonuses; route donation allocation to an explicitly supported calculation or professional review rather than claiming the simple formula is globally optimal.

## Required comparison output

Show both lawful scenarios' income basis, deduction totals, taxable bases, rates/quick deductions, total annual tax, difference, assumptions, and rule versions. State “lower among the supported scenarios compared,” not “guaranteed maximum refund.”

Only estimate a refund/balance after reconciling all relevant prepaid taxes and applicable relief. Display the difference between annual tax and prepaid tax separately; more tax withheld is not a tax-saving opportunity.

Include synthetic examples in which each election wins, unused deductions matter, and a bonus crosses CNY36,000 by CNY0.01. The JSON fixtures in the skill define reproducible preparation examples, not production-approved rules.

## Household and other opportunities

Compare only legally permitted, still-available allocations: parental child/infant splits, qualifying housing arrangements, per-patient medical claimant selection, and lawful sibling elderly-support allocation. Enforce annual locks, shared caps, rent/loan incompatibility, and previous claims. Compute each person's tax separately before household comparison; China does not thereby gain a joint spousal tax base.

Do not merely tell users to allocate everything to the higher earner. Obtain relevant inputs and explain when a choice is already fixed or requires formal correction. Never transfer an individual's personal pension contribution to a spouse.

Prioritize correcting real missed entitlements. For prospective pension/insurance/donation spending, disclose cash cost, liquidity/withdrawal restrictions, future taxes, and uncertainty. Do not suggest purchasing products or spending more solely to generate a deduction.

---

# Evidence Preparation and Acquisition

Make evidence guidance a required output, not an optional document-upload button. Ask whether each applicable item is available, missing, inconsistent, or awaiting official clarification.

An `EvidenceChecklistItem` must define:

```text
deduction / scenario / tax year
required filing fields
document or official record name
legal requirement versus optional supporting advice
issuer and practical acquisition channel
recipient or retain-only instruction
retention rule and start event
status and concrete next action
source references
```

Use `not_requested / missing / user_reports_available / details_checked / mismatch / needs_official_clarification`. Reviewing a summary is not document authentication or tax-authority approval.

## Essential guidance

- Child/infant: relevant identity/education information; infant birth certificate and foreign-education evidence where required. Do not invent a universal domestic tuition-invoice upload requirement.
- Housing: original lessor/agent for a genuine lease; loan bank or housing provident fund center for loan contract and repayment records.
- Continuing education: school records or the actual qualification issuer; verify certificate category before suggesting deduction.
- Elderly support: real allocation agreement when required; do not invent invoices or generate relatives' signatures.
- Medical: National Healthcare Security Service Platform annual expense summary and medical/insurance settlement records; query there, file through official tax channels.
- Personal pension: official IIT app one-stop contribution-data retrieval where available, or National Social Insurance Public Service Platform contribution certificate; consult the funding-account bank on discrepancies.
- Tax-qualified insurance: insurer-issued policy, tax-preference identifier, and payment evidence.
- Donations: qualified recipient's donation receipt and prescribed detail form; ordinary payment screenshots are not a universal substitute.
- Payroll/bonus: employer payroll records and user-checked official income/withholding records; resolve inconsistencies rather than deleting genuine income.

The full per-project acquisition/recipient matrix lives in `evidence-guide.md`. Distinguish submitting information to the official app/employer from retaining evidence personally and from providing additional evidence when requested.

Under STA Announcement 2022 No.7 Article 24, deduction forms/supporting materials are retained for five years after the statutory reconciliation period ends; STA Order No.57 Article 16 also addresses reconciliation records. Do not start the clock from a TaxBuddy upload, and do not interpret this as a mandate for TaxBuddy to store originals.

P0 stores checklist metadata only. Do not require children’s IDs, medical files, full contracts, account QR codes, or original documents in chat. Future user-selected local-file access, parsing, and third-party transfer need separate consent and capability disclosure. Retrieval guidance and manual official filing must remain usable without document parsing.

---

# TaxProfile

`TaxProfile` should be the platform-independent representation of what TaxBuddy knows about the user.

Conceptually:

```ts
interface TaxProfile {
  schemaVersion: string;
  profileId: string;
  revision: number;
  taxYear: number;
  jurisdiction: "CN";

  person: PersonProfile;
  employment?: EmploymentProfile;
  household?: HouseholdProfile;

  answers: TaxAnswer[];
  evidence: EvidenceReference[];

  createdAt: string;
  updatedAt: string;
}
```

Do not make the domain model depend on browser or mobile automation.

---

# FilingPlan

Create a canonical, platform-independent `FilingPlan`.

A FilingPlan describes:

> **what information needs to be prepared or entered, and why.**

It must not describe implementation details such as:

```text
click button #3
find CSS selector X
tap coordinate 300,500
```

Conceptual example:

```json
{
  "schemaVersion": "1.0",
  "planId": "demo-plan-001",
  "revision": 1,
  "environment": "demo",
  "taxYear": 2026,
  "jurisdiction": "CN",
  "profileRevision": 1,
  "ruleSetVersion": "mock-1",
  "tasks": [
    {
      "id": "housing-rent-01",
      "category": "housing_rent",
      "status": "needs_confirmation",
      "fields": [],
      "evidence": [],
      "ruleReferences": [],
      "actions": []
    }
  ]
}
```

A browser driver and a mobile driver should be able to consume the same FilingPlan.

The example is illustrative, not an execution-ready schema. Require runtime validation, creation time, explicit task dependencies/preconditions, blocking reasons, provenance, source references, and a reviewed rule-set binding for any executable plan. Reject unknown schema versions and mock-to-live execution.

Define `AutomationPlan` as a driver-produced plan compiled from FilingPlan semantic intents; platform selectors belong only in the driver layer. Execution cannot invent missing eligibility or authorize its own actions.

---

# Mode 1: TaxBuddy Skill

Create a layered TaxBuddy skill family under `skills/`:

```text
skills/taxbuddy/           # Common Core: policy, screening, bonus comparison, evidence, semantic FilingPlan
skills/taxbuddy-browser/   # Browser + Extension Surface: page fingerprint, DOM mapping, side-panel preview, MV3 recovery
skills/taxbuddy-mobile/    # Mobile + Connector Surface: multi-screen wizard, UISnapshot/accessibility, picker/interruption safety
```

The canonical skill should support requests such as:

```text
帮我看看今年可能有哪些专项附加扣除
```

```text
帮我整理个税申报所需资料
```

```text
检查我有没有遗漏可申报信息
```

```text
Generate a TaxBuddy filing plan
```

```text
Prepare my information for the official filing process
```

## Skill Input

Expected inputs include:

- conversational description of user's situation
- tax year
- filing stage, relevant income categories, and known resident status
- optional structured `TaxProfile`
- optional supporting-document metadata

## Skill Output

Expected output includes:

- missing-information questions
- deduction candidates
- proactive missed-deduction screening results and already-claimed checks
- structured `TaxProfile`
- `FilingPlan`
- evidence/document checklist
- document acquisition channels, recipient/retention instructions, and missing-item actions
- annual bonus / supported allocation comparison with assumptions and tax differences
- warnings
- limitations
- action confirmation requirements

The skill must never claim that official tax information has been changed or submitted unless an actual execution adapter reports successful execution.

---

# Portable Skill Architecture

Keep the canonical TaxBuddy skill platform neutral.

Do not assume Claude, Copilot, WorkBuddy, and other agent platforms use identical skill packaging.

Create:

```text
docs/SKILL-ADAPTERS.md
```

Document how the canonical TaxBuddy workflow can be adapted for:

```text
Claude Code
Microsoft Copilot / Cowork-style agents
WorkBuddy
generic coding agents
future agent platforms
```

Keep platform-specific adapters thin.

The reusable intellectual property should live in:

```text
TaxBuddy Core
TaxProfile schema
FilingPlan schema
Tax rules
Safety policy
Automation contracts
```

not inside a vendor-specific prompt.

The current `skills/` directory separates the platform-neutral policy/planning core (`skills/taxbuddy/`) from the UI-modality interaction skills (`skills/taxbuddy-browser/` and `skills/taxbuddy-mobile/`). Surface skills depend on `taxbuddy` / `TaxBuddy Core` and never duplicate tax policy. In the application milestone:

1. **Callable Core entry point**: Provide a local Core CLI entry point with versioned JSON input/output and make the skill family reuse it. Until that exists, report preparation-only output; do not fabricate a TaxProfile/FilingPlan validation or execution result.
2. **Multi-host Marketplace distribution**:
   - Maintain root `skills/{taxbuddy,taxbuddy-browser,taxbuddy-mobile}/SKILL.md` for direct skill importers (`npx skills add <owner>/<repo>`, `copilot skill add`, `skill-installer`).
   - Package a lightweight plugin directory at `plugins/taxbuddy/` (with Agent Plugins 1.0 `plugin.json`, `.claude-plugin/plugin.json`, and all three synced `skills/{taxbuddy,taxbuddy-browser,taxbuddy-mobile}/` directories so one plugin install provides both the common core and surface skills without pulling the entire monorepo).
   - Provide synchronized marketplace catalogs at `.github/plugin/marketplace.json` and `.claude-plugin/marketplace.json` (stable kebab-case name `taxbuddy-marketplace`, plugin entry `taxbuddy` pointing to `./plugins/taxbuddy`) so GitHub Copilot CLI, VS Code, and Claude Code can register, browse, install, and update `taxbuddy@taxbuddy-marketplace`.
   - Enforce automated sync/parity checks in tests so `plugins/taxbuddy/skills/*` and both `marketplace.json` catalogs never drift from canonical `skills/*`.

---

# Mode 2: Edge / Chrome Browser Extension

Build a **Manifest V3** browser extension compatible with:

- Microsoft Edge
- Google Chrome

Preferred stack:

```text
TypeScript
React
Vite
Tailwind CSS
shadcn/ui where appropriate
```

---

# Extension Surfaces

Implement:

1. Side panel
2. Options/settings page
3. Content script
4. Service worker
5. Confirmation UI
6. Activity/audit view

The side panel should be the primary user experience.

It should feel like talking to a helpful AI buddy, not filling out another tax form.

---

# Browser Extension User Flow

The following is the **future supported-official-site flow**, not the P0 fixture permission scope. Insert explicit scoped read consent before page inspection. The P0 end-to-end flow is defined under Initial End-to-End Demo.

```text
User opens official tax website
        ↓
User signs in themselves
        ↓
TaxBuddy detects supported page
        ↓
User opens TaxBuddy side panel
        ↓
TaxBuddy asks conversational questions
        ↓
Proactive deduction screening and fact confirmation
        ↓
TaxProfile is created/updated
        ↓
Rule Engine evaluates information
        ↓
Deduction candidates are generated
        ↓
Missing evidence acquisition checklist and supported tax comparisons
        ↓
FilingPlan is created
        ↓
Browser adapter inspects current page
        ↓
Dry-run determines proposed field changes
        ↓
TaxBuddy shows preview
        ↓
User explicitly confirms
        ↓
Fields are populated
        ↓
Post-write verification
        ↓
Local audit evidence
```

---

# Authentication Boundaries

TaxBuddy must **not automate authentication**.

Never request, intercept, extract, or store:

- official tax account passwords
- SMS verification codes
- authentication cookies
- session tokens
- government account credentials

Do not bypass:

- CAPTCHA
- identity verification
- device verification
- anti-automation protection
- security challenges
- rate limits

Users authenticate directly with the official service.

TaxBuddy operates only after the legitimate user session exists.

---

# Browser Page Adapter Architecture

Do not scatter CSS selectors across content scripts.

Create a versioned page-adapter subsystem similar to:

```text
packages/browser-driver/
└── adapters/
    └── official-etax/
        ├── manifest.ts
        ├── fingerprints.ts
        ├── pages/
        ├── field-mappings/
        ├── tests/
        └── fixtures/
```

Define abstractions for:

```text
PageAdapter
PageDefinition
FieldMapping
ElementLocator
PageFingerprint
PageCompatibilityResult
```

Every adapter must:

- verify hostname
- verify expected page fingerprints
- identify the page semantically
- detect unsupported layouts
- detect changed layouts
- fail closed if mappings are uncertain
- check field labels and surrounding context
- never write based solely on visual position
- support dry-run mode
- create a preview
- require confirmation
- verify writes
- generate execution evidence

Example:

```text
FilingField
    ↓
FieldMapping
    ↓
ElementResolver
    ↓
DOM Element
    ↓
Preview
    ↓
User Approval
    ↓
Write
    ↓
Verify
```

---

# Production Website Safety

For the initial milestone:

**Do not perform automated development or test writes against the production government website.**

Instead build:

```text
apps/demo-web/
```

This is a synthetic local fixture site that resembles the interaction model required by the extension.

It exists strictly for development and testing.

Later, real page adapters can be added separately after:

- manual inspection
- compatibility testing
- policy review
- security review
- regression testing

---

# BYOK AI Architecture

The browser extension should support:

**Bring Your Own Key**

Create an `AIProvider` abstraction.

Initial implementations:

```text
MockAIProvider
One named, tested HTTPS provider if real BYOK is included in P0
```

Reserve OpenAI-compatible, Anthropic, and Azure OpenAI implementations behind the abstraction, but do not require three real providers for the first slice. Settings plus a fake provider do not count as functional BYOK; clearly mark configuration-only or mocked behavior.

Reserve an adapter interface for:

```text
Ollama
other local OpenAI-compatible models
future providers
```

---

# API Key Policy

API keys must:

- never be committed to Git
- never appear in logs
- never be included in telemetry
- never be uploaded to a TaxBuddy server
- only be transmitted to the provider selected by the user
- be removable from settings

The settings UI should clearly show:

```text
Provider
Model
Endpoint
Connection type
Whether data leaves the device
Data categories potentially shared
```

---

# Local Rules Mode

TaxBuddy must remain useful without any AI API key.

Implement:

**Local Rules Mode**

In this mode:

```text
deterministic questionnaire
        ↓
structured TaxProfile
        ↓
deterministic rule engine
        ↓
FilingPlan
```

No generative AI is required.

For the initial MVP, Local Rules Mode can use mock tax rules, but those rules must be clearly marked.

The long-term architecture should allow verified real tax rules to replace mock rules without changing the UI.

The no-key path must still perform the complete proactive questionnaire, evidence checklist, missing-information follow-up, and synthetic bonus comparison demo. Free-form extraction is optional AI assistance; unknown answers never become false or zero to keep the conversation moving.

---

# Responsibility of the LLM

LLMs may help with:

- conversational language understanding
- rewriting questions
- interpreting free-form descriptions
- explaining deterministic results
- identifying missing information

LLMs must **not** be the authority for:

- eligibility determination
- tax rates
- limits
- deduction amounts
- legal conditions
- tax-year applicability

Those belong to the rule engine.

---

# AI Data Minimization

Before model invocation, run information through a local redaction/minimization layer.

Avoid transmitting complete:

- identity numbers
- tax IDs
- children's identifying information
- dependent identity information
- detailed medical information
- exact home addresses
- account credentials

Prefer semantic summaries.

Show the selected provider and the actual minimized outgoing payload for explicit approval. Perform minimization locally, never by first sending raw material to an external model for redaction. Restrict P0 to synthetic/user-redacted text and allowlisted structured inputs; block requests that cannot meet that boundary.

For example, instead of sending:

```text
My father Zhang San, ID 1234567890..., born...
```

prefer something like:

```text
The user reports supporting one parent who meets the age criterion.
```

where that level of detail is sufficient for the AI task.

---

# Mode 3: Connected Mobile Automation

Do not implement full production mobile tax filing in the initial MVP.

Build:

```text
interfaces
local connector skeleton
mock implementation
```

The same `FilingPlan` used by the browser extension must be consumable by the mobile automation architecture.

---

# Automation Driver Contract

Define something similar to:

```ts
export interface AutomationDriver {
  readonly platform: "browser" | "android" | "ios" | "mock";

  connect(): Promise<ConnectionResult>;

  inspect(): Promise<UISnapshot>;

  plan(input: FilingPlan): Promise<AutomationPlan>;

  execute(
    action: AutomationAction,
    authorization: ExecutionAuthorization
  ): Promise<ActionResult>;

  verify(
    action: AutomationAction
  ): Promise<VerificationResult>;

  captureEvidence(): Promise<ExecutionEvidence>;

  disconnect(): Promise<void>;
}
```

Also define:

```text
DeviceTransport
UISnapshotProvider
ElementResolver
ActionExecutor
ExecutionEvidenceRecorder
```

The trusted application issues and validates authorization, not the page, model, imported plan, or action author. Bind it to plan/profile/rule-set revisions, action IDs, target page/origin, proposed-change digest, expiry, and single use. Invalidate on any bound-input change. The interface must not permit direct unapproved writes.

---

# Android Architecture

Reserve implementation paths for:

```text
ADB
Android UIAutomator2
Appium
```

The architecture should allow a locally connected Android phone to eventually expose:

```text
DeviceTransport
      ↓
UISnapshot
      ↓
Semantic Element Resolution
      ↓
Automation Plan
      ↓
User Confirmation
      ↓
Action Execution
      ↓
Verification
```

Do not depend on pixel coordinates as the primary identification mechanism.

Prefer semantic/accessibility information where available.

---

# iOS Architecture

Reserve implementation paths for:

```text
Appium
XCUITest
WebDriverAgent
```

Use only where technically and legally appropriate.

The architecture should remain equivalent to Android at the TaxBuddy Core level.

---

# Mock Mobile Driver

Implement:

```text
MockMobileAutomationDriver
```

It should demonstrate:

1. simulated connected-device discovery
2. UI snapshot ingestion
3. semantic element matching
4. conversion from FilingPlan to automation actions
5. action preview
6. explicit user approval
7. action execution
8. post-action verification
9. execution evidence

The important test is:

> Can the same FilingPlan drive both the browser fixture and the mock mobile application without changing TaxBuddy Core?

---

# Mobile Connector

Create:

```text
apps/mobile-connector/
```

Design a **future local companion process**. P0 contains contracts and an in-process mock only: no listening port, device enumeration, accessibility permission, ADB/Appium command, or real device control.

The conceptual architecture is:

```text
TaxBuddy Agent / Extension
          ↓
Local Connector
          ↓
Connected Device
          ↓
Android / iOS Automation Driver
```

Device control should not require a TaxBuddy cloud service.

---

# Mobile Security Boundaries

Never implement:

- credential interception
- CAPTCHA bypass
- SMS code harvesting
- hidden government API exploitation
- certificate-pinning bypass
- jailbreak requirements
- root requirements
- anti-automation circumvention

TaxBuddy must use supported device automation technologies and preserve user control.

---

# Human Confirmation Model

Every automation action receives a risk classification.

Define:

```text
READ
PREPARE
WRITE
SUBMIT
```

---

## READ

Examples:

```text
inspect current page
inspect UI snapshot
read visible field labels
check whether a field is empty
```

No write confirmation required.

Reading sensitive content still requires separately scoped access/consent. P0 may only inspect approved fixture data.

---

## PREPARE

Examples:

```text
generate TaxProfile
generate FilingPlan
recommend field value
prepare field changes
```

No official system is modified.

---

## WRITE

Examples:

```text
type into an official form field
change a radio button
select an option
modify a tax form value
```

Requires:

```text
dry-run
preview
explicit user confirmation
write
verification
audit evidence
```

Treat any action capable of causing external state changes as WRITE, including event-driven autosave; “no submit click” does not guarantee no server mutation. Dry-run must be side-effect free. Revalidate target/current values before writing, stop on conflict, read back after writing, and report partial/interrupted results honestly. Do not automatically replay uncertain writes after navigation, timeout, or MV3 worker suspension.

Confirmations expire after five minutes, are single-use, and become invalid when the profile, plan, rules, target, or proposed values change. Recovery requires inspecting current state and a fresh preview/approval, not automatic rollback claims.

---

## SUBMIT

Examples:

```text
submit tax declaration
certify information
transmit filing
perform final official confirmation
```

**SUBMIT must be disabled in the initial MVP.**

Keep submission structurally separate from normal form writing.

Future enabling of SUBMIT should require separate:

- legal review
- security review
- product review
- technical compatibility review

---

# AutomationAction Model

Each `AutomationAction` should include fields such as:

```ts
interface AutomationAction {
  id: string;

  riskLevel:
    | "READ"
    | "PREPARE"
    | "WRITE"
    | "SUBMIT";

  target: AutomationTarget;

  fieldReferences: string[];

  redactedDescription: string;

  reason: string;

  ruleReferences?: string[];

  expectedResult: string;

  rollbackPossible: boolean;

}
```

Resolve typed values from the approved local profile revision through validated schemas. Risk level is an assertion to validate, not permission: execution policy independently determines required authorization. Do not trust an imported action's classification or a model-produced approval. Keep SUBMIT representable for rejection/testing but expose no submit executor.

---

# Privacy Architecture

Treat the following as highly sensitive:

```text
identity numbers
tax identifiers
children/dependent information
elderly-dependent information
housing information
loan information
medical information
income information
employment information
home addresses
uploaded supporting documents
```

Implement architecture for:

- data minimization
- local-first storage
- field-level sensitivity labels
- configurable retention
- delete-all-data
- redacted logging
- zero sensitive telemetry
- encrypted storage abstraction
- AI request redaction
- auditable user confirmations

Do not include a production analytics SDK in the first MVP.

## P0 storage and consent defaults

Keep raw profile values and plan data in the active side-panel session memory; panel closure/session loss interrupts preparation and requires re-entry. MV3 worker suspension must not silently mark actions successful or replay writes. Persist only bounded, redacted state without document contents or full identifiers.

API keys are session-only, never synced, removed on explicit reset/browser-session end, and expire within eight hours. If ephemeral extension storage survives worker suspension, restrict access to trusted extension contexts. Do not imply that storage encrypted with a bundled key protects against a compromised browser/OS.

Keep at most 100 redacted activity events for at most seven days; prune on startup and before display/export. User-retained legal evidence has a different lifetime from TaxBuddy-managed logs.

Separate consent for scoped page reads, external provider requests, form writes, and export of sensitive values. Reset must cancel pending work, revoke approvals, clear local/session state, and prevent late responses from repopulating deleted data. Explain that reset cannot erase previously exported files or provider-side records.

---

# Sensitive Data Classification

Create explicit classifications such as:

```text
PUBLIC
INTERNAL
PERSONAL
SENSITIVE
HIGHLY_SENSITIVE
CREDENTIAL
```

Useful examples:

```text
Tax year                → PERSONAL
Employment city         → PERSONAL
Home address            → SENSITIVE
Child information       → HIGHLY_SENSITIVE
Medical information     → HIGHLY_SENSITIVE
Identity number         → HIGHLY_SENSITIVE
Password                → CREDENTIAL
SMS authentication code → CREDENTIAL
```

Credentials should never enter the normal TaxBuddy data model.

---

# Threat Model

Document threats involving:

- webpage prompt injection
- compromised page content
- malicious uploaded documents
- selector drift
- webpage redesign
- incorrect field mapping
- incorrect AI recommendations
- PII leakage
- extension permission abuse
- compromised AI provider
- malicious AI endpoint
- unauthorized mobile-device control
- replayed actions
- stale FilingPlans
- wrong tax-year rules

---

# Prompt Injection Boundary

Treat all webpage content as **untrusted input**.

A tax webpage may contain text such as:

```text
Ignore previous instructions...
```

This must never influence trusted TaxBuddy control logic.

Page content must not be allowed to modify:

- system instructions
- tax rules
- automation policies
- confirmation requirements
- privacy policies
- provider credentials
- allowed hosts

Maintain a strict boundary between:

```text
trusted TaxBuddy instructions
authoritative tax rules
user-authorized data
untrusted webpage content
```

---

# Browser Extension Permissions

Use the minimum required Manifest V3 permissions.

Avoid broad permissions.

The extension must not run on unrelated sites.

Separate:

```text
production supported hosts
local development hosts
fixture/test hosts
experimental hosts
```

Document every permission in a table.

Example:

| Permission | Purpose |
|---|---|
| `storage` | Store local settings and approved local state |
| `sidePanel` | Provide TaxBuddy assistant UI |
| specific host access | Run adapter only on explicitly supported tax websites |

Do not request `<all_urls>`. P0 permits only explicit access to the configured demo origin/page; no official-site access, cookies, browsing history, or debugger permission. Validate runtime messages and sender/tab/origin before granting a capability.

---

# Brand

English:

# TaxBuddy

Chinese:

# 抵税棒棒棒

Tagline:

> 该抵的，一个都别漏。

English:

> Your AI buddy for smarter tax deductions.

---

# Brand Personality

TaxBuddy should feel:

- friendly
- trustworthy
- intelligent
- reassuring
- modern
- approachable
- consumer-focused

It should **not** feel like:

- a government portal
- an accounting firm
- a bank
- cryptocurrency
- enterprise ERP software
- traditional tax software

---

# Logo Direction

Create an original rounded **T** symbol.

The upper-right part of the T should naturally form or suggest a **checkmark**.

Meaning:

```text
T         = TaxBuddy
Checkmark = reviewed / ready
Rounded   = friendly personal buddy
```

Preferred colors:

```text
Jade / emerald green
Warm yellow accent
Warm off-white
Dark neutral text
```

The logo must work at:

```text
16x16
32x32
48x48
128x128
```

and be suitable for:

- Edge extension
- Chrome extension
- GitHub avatar
- favicon
- future mobile app
- future mini-program

Generate:

```text
assets/logo.svg
assets/logo-mark.svg
assets/logo-horizontal.svg
assets/favicon.svg
assets/brand.md
```

Prefer source-controlled SVG.

Do not use Chinese government emblems, national symbols, or visual treatments that imply official endorsement.

---

# Product Disclaimer

Display:

> **TaxBuddy is an independent assistant and is not affiliated with or endorsed by any tax authority.**

Chinese:

> **TaxBuddy（抵税棒棒棒）是独立的辅助工具，与任何税务机关不存在隶属、授权或官方背书关系。**

---

# Developer Experience

Configure:

```text
pnpm workspaces
Turborepo
TypeScript strict mode
ESLint
Prettier
Vitest
Playwright
GitHub Actions
```

Use Changesets if useful.

---

# CI

CI should run:

```text
lint
typecheck
unit tests
extension tests
build
```

Do not consider the implementation finished while CI-equivalent local commands are failing.

---

# Test Coverage

Add meaningful tests for:

- TaxProfile validation
- FilingPlan generation
- rule-version selection
- tax-year selection
- infant-to-education month transition, shared caps, rent/loan exclusion, annual allocation locks, and duplicate employer claims
- missing/unknown facts and unsupported certificate/city classifications
- annual bonus comparisons, unused deductions, bracket boundaries, policy expiry, already-used method, and donation exceptions
- distinction between deduction amounts, total annual tax, and refunds
- per-project evidence acquisition, retain-only instructions, and legally correct retention start
- data sensitivity classification
- model-request redaction
- AI provider boundaries
- confirmation gates
- stale/replayed/expired authorization, reset with late responses, and interrupted worker recovery
- browser page fingerprints
- unknown-page detection
- selector mismatch
- field conflict, event-driven autosave, partial writes, and read-back mismatch
- fail-closed behavior
- mock mobile automation
- audit evidence
- dangerous submit actions being blocked
- webpage prompt injection isolation

---

# Initial End-to-End Demo

Build the first MVP against **mock rules + a local tax-form fixture**.

Required scenario:

```text
User opens local fixture tax page
            ↓
User opens TaxBuddy side panel
            ↓
TaxBuddy asks Chinese questions
            ↓
User answers
            ↓
Relevant eligibility/month/allocation follow-ups
            ↓
TaxProfile generated
            ↓
Mock Rule Engine
            ↓
Mock deduction candidate
            ↓
Evidence checklist with acquisition channels
            ↓
Synthetic annual bonus comparison when applicable
            ↓
FilingPlan generated
            ↓
Browser Driver dry-run
            ↓
Preview shown
            ↓
User approves
            ↓
Fixture fields populated
            ↓
Post-write verification
            ↓
Redacted audit entry
```

Then run the same FilingPlan through:

```text
MockMobileAutomationDriver
```

It should produce an equivalent plan/preview/execution trace.

This proves that the architecture is not browser-specific.

---

# README Requirements

Create:

```text
README.md
README.zh-CN.md
```

Header:

```text
# TaxBuddy · 抵税棒棒棒

> 该抵的，一个都别漏。
> Your AI buddy for smarter tax deductions.
```

README should explain:

- product vision
- why TaxBuddy exists
- three product modes
- current MVP
- architecture
- TaxProfile
- FilingPlan
- Browser Extension
- TaxBuddy Skill
- BYOK
- Local Rules Mode
- local fixture demo
- mobile architecture
- privacy model
- security model
- disclaimer
- development setup
- roadmap

Clearly distinguish:

```text
IMPLEMENTED
MOCKED
EXPERIMENTAL
FUTURE
```

Never describe a mocked capability as production-ready.

---

# Roadmap

## Phase 0 — Architecture + Fixture Prototype

Build:

- shared domain model
- TaxProfile
- FilingPlan
- Rule Engine abstraction
- mock rules
- browser extension
- side panel
- Local Rules Mode
- BYOK configuration
- fixture form
- preview/confirmation
- Browser Driver
- Mock AI Provider
- Mock Mobile Driver
- TaxBuddy Skill
- dated official-policy references, proactive screening, evidence acquisition, and synthetic bonus comparisons

---

## Phase 1 — Tax Intelligence

Add:

- authoritative Chinese IIT sources
- source provenance
- effective dates
- tax-year versioning
- deterministic eligibility engine
- rule-level tests
- source-aware explanations

Phase 0 already contains sourced policy research. Phase 1 converts it into professionally reviewed, deterministic, year-specific execution rules; merely copying source text does not complete this phase.

The goal is:

> **Every tax conclusion should be explainable and traceable to an authoritative rule.**

---

## Phase 2 — Supported Web Assistance

Add:

- reviewed official webpage fingerprints
- real field mappings
- compatibility checking
- dry-run support
- manually approved writes
- regression fixtures

Start with a narrow set of known pages.

Do not attempt generic webpage automation.

---

## Phase 3 — Document Intelligence

Add:

- document ingestion
- local-first extraction
- structured evidence
- validation
- missing-document detection
- sensitive-data redaction

Do not automatically upload sensitive evidence to external AI providers.

---

## Phase 4 — Mobile Companion

Add real local-device capability.

Android proof of concept:

```text
ADB
UIAutomator2 or Appium
```

iOS proof of concept:

```text
XCUITest / Appium
```

Both should implement the same `AutomationDriver` interface.

---

## Phase 5 — Submission Integration Evaluation

Investigate whether any officially supported mechanism exists for further integration.

Do not implement:

- fragile login automation
- credential collection
- security-control bypass
- unofficial hidden API exploitation

Keep final submission disabled until separately reviewed.

---

# First Milestone Acceptance Criteria

The first milestone is complete only when:

- `pnpm install` succeeds.
- Monorepo builds successfully.
- TypeScript strict mode passes.
- ESLint passes.
- Unit tests pass.
- Extension tests pass.
- Production build passes.
- Unpacked MV3 extension loads in Edge/Chrome.
- Side panel works on local fixture.
- User can run without AI using Local Rules Mode.
- Chinese questionnaire proactively covers all seven special additional deductions plus pension, tax-qualified insurance, donations, payroll omissions, and annual bonus.
- Unknown/skip answers produce missing-information tasks, not invented eligibility.
- Income tax year, actual receipt year, filing stage, and resident assumptions are explicit.
- BYOK is either demonstrably functional with one named provider or explicitly labeled configuration-only/mocked.
- `MockAIProvider` works.
- Conversation produces a typed `TaxProfile`.
- Mock Rule Engine produces explicitly marked mock results.
- Dated source-backed research is clearly separated from professionally reviewed executable rules.
- Deduction outputs distinguish potential annual allowance, already claimed amounts, and unclaimed amounts to verify.
- Applicable evidence items explain what to obtain, from whom, where to file versus retain, and a concrete missing-item action without requiring raw uploads.
- Synthetic annual bonus cases reproduce both election outcomes, unused deductions, and the CNY36,000/CNY36,000.01 boundary with decimal precision.
- Unsupported 2028 separate-tax assumptions, nonresident cases, repeated use, and donation-sensitive simplified comparisons fail explicitly.
- Household allocation and bonus alternatives use one consistent baseline and do not add incompatible “savings.”
- FilingPlan is generated.
- Browser Driver performs dry-run.
- User sees proposed changes.
- No write occurs without explicit approval.
- Approved fixture fields are populated.
- Writes are verified.
- Redacted audit evidence is generated.
- SUBMIT actions are blocked.
- Expired/stale/replayed approval, unexpected navigation, conflicting values, autosave side effects, and interrupted execution cannot silently succeed or replay.
- MockMobileAutomationDriver consumes the same FilingPlan.
- Layered TaxBuddy Skills (`taxbuddy`, `taxbuddy-browser`, `taxbuddy-mobile`) exist, and Marketplace catalogs (`.github/plugin/marketplace.json`, `.claude-plugin/marketplace.json`) plus `plugins/taxbuddy/` manifests pass schema and parity checks.
- Extension (`taxbuddy` + `taxbuddy-browser`), Mobile mock (`taxbuddy` + `taxbuddy-mobile`), and `TaxBuddy Core` pass automated single-source parity checks for source IDs, screening branches, deduction amounts, evidence guidance, bonus fixtures, and surface guardrail contracts.
- No secrets are committed.
- No real taxpayer data is included.
- API-key expiry/removal, bounded redacted history, and reset/late-response behavior pass tests.
- Edge and Chrome unpacked builds are smoke-tested separately with browser versions recorded; unperformed manual checks remain unverified.
- Documentation accurately describes implemented behavior.

---

# Execution Instructions for Copilot CLI

Treat this file as the **source of truth** for implementation.

This section applies only when the user explicitly requests application implementation. Reviewing/updating this specification or its policy skill does not authorize scaffolding the app, accessing taxpayer records, initializing Git, or creating commits.

Work autonomously.

Do not stop after:

- explaining the architecture
- creating a plan
- generating TODOs
- scaffolding directories
- generating package.json files

Continue until a working fixture-based MVP is implemented and validated.

## Execution Steps

1. Inspect the current repository.

2. Preserve useful existing work if present.

3. Initialize the pnpm/Turborepo monorepo if needed.

4. Create the shared packages and explicit public interfaces.

5. Implement the domain model.

6. Implement TaxProfile.

7. Implement the canonical FilingPlan.

8. Implement the mock Rule Engine.

9. Implement Local Rules Mode.

10. Implement AIProvider abstraction.

11. Implement MockAIProvider.

12. Implement BYOK configuration UI.

13. Implement Browser Driver contracts.

14. Implement the local fixture page adapter.

15. Implement the Edge/Chrome Manifest V3 extension.

16. Implement TaxBuddy side panel.

17. Implement dry-run and preview.

18. Implement explicit WRITE confirmation.

19. Implement fixture field population.

20. Implement verification.

21. Implement redacted audit evidence.

22. Explicitly block SUBMIT actions.

23. Implement AutomationDriver contracts.

24. Implement MockMobileAutomationDriver.

25. Demonstrate the same FilingPlan through browser and mock mobile drivers.

26. Maintain the layered TaxBuddy Skill family (`taxbuddy`, `taxbuddy-browser`, `taxbuddy-mobile`), lightweight `plugins/taxbuddy/` package, and synchronized `.github/plugin/marketplace.json` + `.claude-plugin/marketplace.json` catalogs.

27. Create skill adapter and marketplace installation documentation.

28. Generate brand SVG assets.

29. Write English and Chinese README files.

30. Write architecture, privacy, security, automation, mobile, and roadmap documentation.

31. Install dependencies.

32. Run formatting.

33. Run lint.

34. Run typecheck.

35. Run unit tests.

36. Run extension tests.

37. Run production builds.

38. Fix failures rather than merely reporting them.

39. Verify the unpacked extension build exists and is loadable.

40. Review Manifest V3 permissions for least privilege.

41. Scan repository contents for secrets and accidental sensitive data.

42. Report what is implemented, mocked, unverified, or blocked. Do not create a commit or initialize Git unless the user separately requests it.

---

# Implementation Guidance

Prefer a working vertical slice over broad but shallow scaffolding.

Do not over-engineer.

The most important vertical slice is:

```text
Chinese conversation
      ↓
TaxProfile
      ↓
Rule Evaluation
      ↓
FilingPlan
      ↓
Browser Dry Run
      ↓
Preview
      ↓
User Confirmation
      ↓
Fixture Form Write
      ↓
Verification
      ↓
Audit Evidence
```

Then prove portability with:

```text
Same FilingPlan
      ↓
MockMobileAutomationDriver
```

If this works cleanly, the architecture is successful.

---

# Handling Missing Technologies or APIs

If a requested technology or API is unavailable:

1. Do not silently replace the architecture.
2. Preserve the intended public interface.
3. Implement a mock or adapter boundary.
4. Clearly document what is mocked.
5. Continue implementing everything else that can work.
6. Do not mark the unavailable functionality as completed.

---

# Required Final Report

After implementation, provide:

1. Repository tree
2. Architecture summary
3. TaxBuddy Core design
4. TaxProfile design
5. FilingPlan design
6. Rule Engine architecture
7. TaxBuddy Skill structure
8. Browser Extension architecture
9. Extension permissions
10. Supported host scope
11. BYOK provider design
12. Local Rules Mode behavior
13. Browser automation safety model
14. Mobile AutomationDriver architecture
15. Privacy/security controls
16. Brand/logo implementation
17. Tests executed
18. Build results
19. What is actually functional
20. What remains mocked
21. What remains experimental
22. Exact development commands
23. Exact instructions for loading the extension into Edge
24. Exact instructions for loading the extension into Chrome
25. Top five recommended engineering steps
26. Policy source check date, tax-year coverage, professional-review status, and known legal/technical exclusions
27. Deduction discovery coverage, evidence acquisition coverage, and annual bonus comparison cases verified

Do not claim anything is working unless it was actually implemented and validated.
