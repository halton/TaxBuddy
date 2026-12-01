# Skill Adapters & Marketplace Distribution Guide

TaxBuddy ships a **three-skill layered family** so common tax policy stays 100% unified while browser and mobile UI workflows remain specialized:

1. **`skills/taxbuddy/`** — Platform-neutral Common Core (7+N deduction screening, bonus/household comparison, evidence acquisition matrix, 5-part report).
2. **`skills/taxbuddy-browser/`** — Browser + MV3 Extension UI layer (page fingerprint, DOM semantic mapping, masked preview, zero-autosave dry-run, MV3 interruption recovery).
3. **`skills/taxbuddy-mobile/`** — Mobile App + Connector UI layer (multi-screen wizard stacks, `UISnapshot` Accessibility matching, wheel pickers, call/lock interruption safety).

---

## 1. GitHub Copilot CLI & VS Code (Marketplace)

Register the repository as a marketplace and install the lightweight `taxbuddy` plugin (`./plugins/taxbuddy`):

```bash
copilot plugin marketplace add halton/TaxBuddy
copilot plugin install taxbuddy@taxbuddy-marketplace
```

For local repository development without network:

```bash
copilot --plugin-dir ./plugins/taxbuddy
```

## 2. Claude Code (Marketplace)

`.claude-plugin/marketplace.json` and `plugins/taxbuddy/.claude-plugin/plugin.json` are pre-synchronized:

```text
/plugin marketplace add halton/TaxBuddy
/plugin install taxbuddy@taxbuddy-marketplace
```

## 3. Cursor, Codex, Windsurf, WorkBuddy & Generic Agents (`npx skills`)

Import directly from canonical root `skills/`:

```bash
npx skills add halton/TaxBuddy
# Or install a single layer:
npx skills add halton/TaxBuddy --skill taxbuddy
```

## 4. Callable Local Core CLI

When running inside a built checkout of this repository, agents can invoke the deterministic Core CLI (zero browser permissions):

```bash
pnpm taxbuddy:cli --fixture shanghaiRenterWithChildAndParent --surface browser --format json
pnpm taxbuddy:cli --fixture shanghaiRenterWithChildAndParent --format markdown
```

Maintain synchronization after editing `skills/*` via:

```bash
pnpm skill:sync
pnpm skill:check
```
