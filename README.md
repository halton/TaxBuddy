# TaxBuddy · 抵税棒棒棒

> 该抵的，一个都别漏。  
> Your AI buddy for smarter tax deductions.

![TaxBuddy Logo](./assets/logo-horizontal.svg)

> **MOCK DATA — NOT FOR TAX FILING**  
> **模拟数据，仅用于功能演示，不可用于实际税务申报。**  
> **TaxBuddy is an independent assistant and is not affiliated with or endorsed by any tax authority.**

TaxBuddy (`抵税棒棒棒`) is a local-first, compliance-first prototype that helps resident individuals in China proactively discover eligible Individual Income Tax (IIT) deductions, obtain required supporting records, compare lawful annual one-off bonus and household allocation options, and fill a local demonstration form with explicit human confirmation and post-write read-back verification.

Chinese documentation: **[README.zh-CN.md](./README.zh-CN.md)**

---

## Capability Status Matrix

| Capability                                                        | Status                         | Notes                                                                                       |
| ----------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------- |
| Shared `TaxProfile`, `FilingPlan`, and `AuthorizationGuard`       | `IMPLEMENTED`                  | Zod-validated schemas, 5-minute single-use confirmation, `SUBMIT` blocked                   |
| 7+N Proactive Deduction Screening & Evidence Guide                | `IMPLEMENTED` (`MOCKED` rules) | Backed by 16 official sources (`S01`–`S16`, checked `2026-12-01`) marked `mock` for demo    |
| Exact Integer-Fen Annual Bonus & Household Comparator             | `IMPLEMENTED`                  | Reproduces `bonus-cases.json`, `36,000.00`/`36,000.01` cliff warning, `2028` expiry gate    |
| Edge / Chrome MV3 Extension + `demo-web` Fixture                  | `IMPLEMENTED`                  | Side panel, options, background worker, content script, zero-autosave dry-run, read-back    |
| Layered Skills (`taxbuddy`, `-browser`, `-mobile`) & Marketplace  | `IMPLEMENTED`                  | Agent Plugins 1.0 `plugin.json` + `.github/plugin/` & `.claude-plugin/` catalogs + Core CLI |
| AI Provider (`MockAIProvider`)                                    | `MOCKED`                       | Deterministic offline extraction with local PII scrubbing; zero API keys or network calls   |
| Mobile Automation (`MockMobileAutomationDriver`)                  | `MOCKED`                       | In-process Accessibility `UISnapshot` mock consuming shared `FilingPlan`; no device access  |
| Official Tax Website Integration / Real BYOK / Real Mobile Device | `FUTURE`                       | Separately gated behind professional rule, security, and privacy reviews                    |

---

## Architecture Overview

`one TaxBuddy Core → one canonical FilingPlan → multiple surface adapters & layered skills`

- **Packages (`packages/*`)**: `shared`, `tax-domain`, `privacy`, `rule-engine`, `filing-plan`, `core`, `automation-contracts`, `browser-driver`, `mobile-driver`, `ai-provider`.
- **Apps (`apps/*`)**: `demo-web` (`http://127.0.0.1:4173`), `extension` (MV3 unpacked bundle at `apps/extension/dist`), `mobile-connector` (in-process companion mock).
- **Skills & Marketplace (`skills/*`, `plugins/taxbuddy/*`)**: Common `taxbuddy` skill composed with `taxbuddy-browser` and `taxbuddy-mobile`.

See [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md), [`docs/PRIVACY.md`](./docs/PRIVACY.md), [`docs/SECURITY.md`](./docs/SECURITY.md), and [`docs/SKILL-ADAPTERS.md`](./docs/SKILL-ADAPTERS.md).

---

## Quick Start & Development Commands

### Prerequisites

- **Node.js** `>= 22` (verified on `v25.9.0`)
- **pnpm** `10.34.9` (`npm install -g pnpm@10`)

### Install, Build, and Verify

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm skill:check
pnpm check:repo
```

### Run the Local Demo Form & Core CLI

```bash
# Start local synthetic demo form at http://127.0.0.1:4173
pnpm --filter @taxbuddy/demo-web preview

# Run the zero-browser-permission Core CLI
pnpm taxbuddy:cli --fixture shanghaiRenterWithChildAndParent --format markdown
```

---

## Loading the Unpacked MV3 Extension

First run `pnpm build` so `apps/extension/dist` is generated.

### Microsoft Edge

1. Open `edge://extensions` in Microsoft Edge.
2. Enable **Developer mode** (开发人员模式).
3. Click **Load unpacked** (加载解压缩的扩展) and select `apps/extension/dist`.
4. Start `pnpm --filter @taxbuddy/demo-web preview`, open `http://127.0.0.1:4173`, and click the TaxBuddy toolbar icon to open the Side Panel.

### Google Chrome

1. Open `chrome://extensions` in Google Chrome.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select `apps/extension/dist`.
4. Open `http://127.0.0.1:4173` and open the TaxBuddy Side Panel.

### Verified Browser Baseline (`2026-12-02`)

- **Microsoft Edge Stable `158.0.4370.45` (macOS arm64)**: Unpacked MV3 extension load, service worker activation, dry-run preview, confirmation, fill, and DOM read-back verified.
- **Chrome for Testing / Chromium `159.0.8154.6` (macOS arm64)**: Unpacked MV3 extension full E2E and safety isolation suites verified.
- **Branded Google Chrome.app manual UI smoke**: `UNVERIFIED` on build host (`Google Chrome.app` not installed locally; manual `chrome://extensions` UI smoke check remains required on a machine with branded Chrome installed).

---

## Importing the Skills via Marketplace

```bash
# GitHub Copilot CLI
copilot plugin marketplace add halton/TaxBuddy
copilot plugin install taxbuddy@taxbuddy-marketplace

# Claude Code
/plugin marketplace add halton/TaxBuddy
/plugin install taxbuddy@taxbuddy-marketplace

# Universal Agent Skills CLI
npx skills add halton/TaxBuddy
```

---

## License

MIT — see [`LICENSE`](./LICENSE) and [`docs/ROADMAP.md`](./docs/ROADMAP.md).
