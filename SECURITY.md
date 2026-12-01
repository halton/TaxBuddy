# Security Policy

## Scope & P0 Security Boundaries

TaxBuddy is a local-first, human-confirmed preparation assistant:

- **No authentication interception**: Never requests, intercepts, or stores official tax passwords, SMS verification codes, cookies, session tokens, or CAPTCHA solutions.
- **No final submission (`SUBMIT` blocked)**: Final declaration submission is structurally disabled across `@taxbuddy/automation-contracts`, `@taxbuddy/browser-driver`, `@taxbuddy/mobile-driver`, and `@taxbuddy/extension`.
- **Least-privilege MV3 extension**: P0 requests only `sidePanel`, `storage`, `activeTab`, and loopback demo `http://127.0.0.1/*`—never `<all_urls>`, `cookies`, `history`, `debugger`, or official government domains.
- **Prompt-injection isolation**: Webpage text, imported JSON, and model outputs are untrusted data validated via strict Zod schemas; they cannot mint `ExecutionAuthorization`, change rules, or bypass confirmation.

## Reporting a Vulnerability

Please report security issues privately via GitHub Security Advisories on `https://github.com/halton/TaxBuddy/security/advisories` rather than posting exploitable details in public issues. Include reproduction steps using synthetic data only.
