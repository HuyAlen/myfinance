# MYFINANCE-UI-P6 — AI Financial Companion

Baseline: 2496fcb87a0a21e92c4e5405dab35a3161697525 (UI-P5 merge).

## Scope
- Inline AI Companion entry only on /ai-insights, inside the existing authenticated AppShell. Existing global floating AI launcher remains deliberately OFF. The page button reuses the original lazy-loaded drawer and open/close lifecycle, not a second assistant or new provider.
- Static spherical, theme-aware orb in the entry, header, welcome and assistant messages. Fine-pointer-only decorative 3D tilt, no autonomous motion, reduced-motion-safe chat entry/caret/scroll, forced-colors support.
- Actual local auth/hydration, history/request and last assistant response status. Replace unsupported provider-online/security badge and simulated completed analysis stage with truthful text. Interrupted response presentation does not change stored messages.
- Explicit user opening/sending, existing SSE route, token handling, chat persistence, P0.2 privacy policy, source/fallback labels, pending action approval, all backend/data and recurring behavior remain unchanged. No new API, external payload, library or financial advice logic.

## QA
- Same-SHA TypeScript, ESLint, all Vitest including existing privacy integration tests, production build.
- Check /ai-insights entry and no global floating AI launcher on other routes. Signed-out redirect; opening must not send a question automatically. Verify history/open/new/close/stop/retry, missing session, auth/hydration, error and successful response; no fake provider health or completion of a financial action.
- Verify original action forms and pending confirmations with disposable fixtures only. Confirm no additional request bodies or finance data exposure. Existing API privacy enforcement remains authoritative.
- Desktop keyboard and 375/390px iPhone: visible controls, open focus, restore focus on close, no horizontal overflow, overlay suppression, theme and OS reduced-motion checks. Authenticated browser and physical-device tests remain separate from unit/SSR/source contracts.
- Rollback: revert UI-P6 only; no database or production data rollback.
