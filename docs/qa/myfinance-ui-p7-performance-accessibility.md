# MYFINANCE-UI-P7 — Performance & Accessibility

Baseline: 2ead6ba461858f1347defe9d847b8d1061a1a865 (UI-P6 merge). This phase is presentation-only. P0.3 remains independent.

## Improvements
- Chat follows the latest content only near the bottom; native scroll input pauses following and a 44px jump button restores it. Coalesce scroll writes into one animation frame; cancel on close/unmount. Instant writes avoid restarting a smooth scroll for every stream chunk. New questions and explicitly selected histories resume following. Memoize unchanged message components.
- Hidden history panel becomes inert (not keyboard-focusable); visible history close focus and restore focus; Escape closes history before the drawer. Larger drawer toolbar/send/stop and history targets, named text inputs, Vietnamese IME composition guard. Existing desktop nonmodal drawer semantics remain unchanged; this is not a modal redesign.
- Defer optional cash-flow aggregation until its view is selected; keep exact data and default chart. Memoize stable world building SVGs and gate their lift to a fine pointer plus OS motion preference. No new package, network call, persistent preference, GPU render loop or data mutation.
- Scoped reduced-motion and forced-colors guardrails, selected/focus indications. Keep existing shell scroll owner, navigation, financial formulas, storage, API privacy, request payloads and confirmation paths.

## Automated gate
- Same-SHA TypeScript, ESLint, all Vitest (including privacy tests and UI-P1–P6), production build.
- Unit test native scroll position edge cases and one-frame scheduling, cancellation and resume; source contracts and server-rendered markup budgets (24 KiB combined raw enhancement CSS, 64 KiB raw Financial World markup). These are source/SSR budget guards, not measured network transfer or FPS.

## Browser/device release verification (not satisfied by CI alone)
- Authorized test account with disposable fixtures; verify existing login, dashboard values, wallet/portfolio actions, exact goal thresholds, both world views, chat history/new/send/stop/retry and action-form confirmations. No production record changes.
- Desktop Chrome and physical iPhone Safari (375/390px): test rapid streaming, scrolling upward and resuming, reopening, orientation, keyboard, history focus, native momentum and no horizontal clipping. Use keyboard Tab/Shift+Tab, Escape, Vietnamese IME; test OS reduced motion and Windows forced colors, light/dark/seasonal themes.
- Capture traces on the same device/baseline and compare dropped frames, long tasks, layout shifts, first-open time and interaction latency; record actual data, not estimated FPS. No claim of browser or WCAG certification before tests are performed.
- Rollback: revert UI-P7 only, no database changes.
