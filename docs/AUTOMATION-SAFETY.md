# Automation Safety Model

## Risk Levels

1. **`READ`**: Scoped inspection of allowlisted fixture fields after explicit user read consent. Never reads hidden tokens, cookies, or password inputs.
2. **`PREPARE`**: Local deterministic rule evaluation, bonus/household comparison, and side-effect-free Dry-Run diff computation (`0` `input`/`change`/`blur` events fired).
3. **`WRITE`**: Requires a single-use, 5-minute `ExecutionAuthorization` issued from a trusted UI confirmation event. Re-inspects live field values immediately before writing, halts on `FIELD_CONFLICT` if a non-empty differing value exists, and verifies every written control via mandatory DOM/Accessibility read-back (`READBACK_MISMATCH` on discrepancy).
4. **`SUBMIT`**: Structurally blocked in P0 (`supportsSubmit: false`, `SUBMIT_BLOCKED`).

## Interruption & MV3 Service Worker Recovery

- Before sending `CONTENT_WRITE_DEMO_FIELDS`, `ExtensionCoordinator` writes a sanitized in-flight marker (`taxbuddy.inFlightWriteMarker.v1`) and removes it upon completion.
- If the MV3 service worker suspends/restarts or the tab closes mid-write, the next inspection clears the marker, records `execution_interrupted`, surfaces a warning banner, and **never** automatically replays uncertain writes.
