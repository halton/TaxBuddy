# Privacy, Storage, and Data Retention

## P0 Data Handling Defaults

1. **Zero Backend & Zero External Network**:
   - No TaxBuddy server, analytics SDK, crash uploader, or browser sync storage (`chrome.storage.sync` is never used).
   - P0 uses `Local Rules Mode` + offline `MockAIProvider`; no taxpayer data or API keys leave the device.
2. **Active Session Memory Only for Sensitive Values**:
   - `TaxProfile`, user answers, and unmasked field values live exclusively in the Side Panel's React session memory.
   - Closing the side panel clears unpersisted session values (verified by `e2e/extension-safety.spec.ts`).
3. **Bounded Redacted Activity Log (`chrome.storage.local`)**:
   - Key: `taxbuddy.redactedActivityHistory.v1`.
   - Stores redacted Chinese event summaries and opaque `plan-<taxYear>-r<revision>` identifiers—never names, ID numbers, phone numbers, addresses, medical amounts, or child birthdates.
   - Automatically pruned on startup and before read/append to **at most 100 events** and **at most 7 days**.
4. **Scoped Consents & Reset Semantics**:
   - Separate user actions gate page reading (`read_demo_page`), field writing (`write_demo_fields`), and optional inclusion of session values in Markdown exports (`export_sensitive_summary`).
   - Clicking **清空重置 (Reset All)** increments the coordinator epoch (dropping late async responses so deleted storage is never repopulated), revokes all active confirmation tokens, and clears `chrome.storage.local`.
   - Resetting local extension state cannot delete files previously saved manually by the user outside the extension.
