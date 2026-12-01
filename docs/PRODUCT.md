# Product Overview — TaxBuddy · 抵税棒棒棒

## Mission

Help resident individuals in China proactively discover legitimately eligible Individual Income Tax (IIT) deductions, understand what evidence is needed and where to obtain it, compare lawful annual one-off bonus and household allocation options, and prepare verified form fields without missing entitled deductions.

## Three Surfaces, One Core

1. **Layered TaxBuddy Skills (`skills/` & `plugins/taxbuddy/`)**:
   - `taxbuddy` (Common Core): 7+N proactive screening, bonus/household comparisons, evidence acquisition matrix, 5-part preparation report.
   - `taxbuddy-browser`: Web page fingerprint checks, DOM semantic mapping, masked preview, and MV3 recovery.
   - `taxbuddy-mobile`: Multi-screen mobile wizard stacks, `UISnapshot` Accessibility node matching, and external interruption recovery.
2. **Edge / Chrome Manifest V3 Browser Extension (`apps/extension/`)**:
   - Chinese-first side panel operating in zero-key `Local Rules Mode` against `apps/demo-web` (`http://127.0.0.1:4173`).
3. **Connected Mobile Automation Mock (`packages/mobile-driver/`, `apps/mobile-connector/`)**:
   - In-process `MockMobileAutomationDriver` consuming the exact same `FilingPlan` as the browser driver, with zero network listener or real device control in P0.

## Non-Affiliation Disclaimer

**TaxBuddy（抵税棒棒棒）是独立的辅助工具，与任何税务机关不存在隶属、授权或官方背书关系。**
