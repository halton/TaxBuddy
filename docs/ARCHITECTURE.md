# Architecture — TaxBuddy Monorepo

## Dependency Direction

```text
@taxbuddy/shared               (Clock, Result, TaxBuddyError, bigint fen math, Web Crypto SHA-256)
       ↓
@taxbuddy/tax-domain           (Zod runtime schemas, FactValue<T>, TaxProfile, eligibility & bonus models)
       ↓
  +----+--------------------+
  |                         |
@taxbuddy/privacy     @taxbuddy/rule-engine   (S01–S16 catalog, 7+N evaluator, integer-fen bonus/household comparator)
  |                         |
  +------------+------------+
               ↓
      @taxbuddy/filing-plan    (Platform-neutral semantic FilingPlan + selector/live-env validator)
               ↓
      @taxbuddy/core           (ProactiveQuestionnaireSession, generateFilingPlan, 5-part summary, CLI)
               ↓
@taxbuddy/automation-contracts (RiskLevel, AuthorizationGuard, AutomationPlan, AutomationDriver)
               ↓
  +------------+--------------------+
  |                                 |
@taxbuddy/browser-driver      @taxbuddy/mobile-driver      @taxbuddy/ai-provider
  |                                 |                            |
apps/demo-web & apps/extension  apps/mobile-connector      Layered Skill Contracts
```

## Key Architectural Invariants

1. **Core decides _what_; drivers decide _how_**: `FilingPlan` contains semantic intents (`prepare_fields`, `verify_fields`) and rejects CSS selectors, XPath, pixel coordinates, or scripts.
2. **Zero Node FS in portable packages**: `@taxbuddy/rule-engine`, `@taxbuddy/core`, and `@taxbuddy/ai-provider` run identically in Chrome/Edge MV3 service workers, side panels, and Node CLI.
3. **Automated Single-Source Parity**: `packages/rule-engine/test/skill-parity.test.ts`, `packages/ai-provider/test/ai-provider.test.ts`, and `scripts/sync-marketplace.mjs --check` enforce strict alignment across TypeScript modules, `skills/*`, and `plugins/taxbuddy/*`.
