# Contributing to TaxBuddy · 抵税棒棒棒

## Core Rules

1. **Zero real taxpayer data or secrets**: Use synthetic fixtures only. Never commit real identity numbers, phone numbers, addresses, tax portal credentials, or API keys.
2. **Authoritative rules over LLM memory**: Tax rules belong in `@taxbuddy/rule-engine` and `skills/taxbuddy/references/*` with explicit `S01`–`S16` provenance and review states (`mock`, `draft`, `research_verified`, `reviewed_for_execution`, `retired`).
3. **Single-source skill & Marketplace parity**:
   - Edit canonical skills under `skills/{taxbuddy,taxbuddy-browser,taxbuddy-mobile}/`.
   - Run `pnpm skill:sync` to synchronize `plugins/taxbuddy/` and `.github/plugin/marketplace.json` + `.claude-plugin/marketplace.json`.
4. **Verification Gate**: Every change must pass:
   ```bash
   pnpm install --frozen-lockfile
   pnpm format:check
   pnpm build
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm test:e2e
   pnpm skill:check
   pnpm check:repo
   ```
