# MYFINANCE-UI-P3 — 3D Wallet & Asset Cards

Baseline: c246bd573992705c840793224dc6d72444347163 (UI-P2). Independent UI-only patch; recurring P0.3 remains excluded.

## Scope
- Wallet list, Portfolio assets and Forex accounts receive a shallow layered card surface. The original theme, highlight rings, semantic status colors, numeric hierarchy and responsive geometry remain authoritative.
- Current wallet balance, portfolio current value and Forex as-of balance get a small decorative embossed label mark. Portfolio and Forex existing value panels get an inset bevel. There are no new financial values, simulated balances, or funding flows.
- Fine-pointer hover plus no-reduced-motion enables actual CSS perspective rotation only on the decorative mark and existing wallet icon. Static on touch/reduced motion. No whole-card transforms, new stacking contexts, overlays, tracking, canvas, WebGL or added packages.
- Existing wallet desktop edit/delete actions now reveal on focus-within and wide touch-only devices; existing mobile menu, action handlers, and 44px controls stay unchanged.
- No new data fetches, data writes, calculations, migration, or changes to AI privacy, recurring or capital-flow rules.

## Verification
- Run exact-SHA TypeScript, ESLint, full Vitest and Next.js build. Source tests verify scope, original amount expressions, future/as-of states, reduced motion and menu isolation.
- Browser preview on synthetic data: wallet types cash/bank/ewallet; zero, negative and large balances; highlighted/reconciled wallets; long names; portfolio positive/negative/unknown ROI; Forex loading, historical balance missing and outside period.
- Verify 375/390px phone and wide touch tablet; no new horizontal scrolling, clipping or touch-dependent tilt; no amount truncation. Desktop mouse and keyboard: icon tilt only, visible focus actions, no menu stacking issues. Test OS reduced motion and forced colors and light/dark theme.
- Check transfers, edit/delete, reconciliation and asset/Forex deposit/withdraw flows using authorized fixtures. Confirm identical values and requests. Do not mutate production records to test.
- Browser and actual-device visual QA remains required before release; CSS source contracts are not evidence of real rendering.
- Rollback: revert UI-P3 commit only; no database rollback.
