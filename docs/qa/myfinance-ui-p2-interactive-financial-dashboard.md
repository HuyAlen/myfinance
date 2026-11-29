# MYFINANCE-UI-P2 — Interactive Financial Dashboard

Baseline: 618777b86b52151b955ec5492454957691cf2a09 (UI-P1).
Independent UI-only change. P0.3 recurring remains excluded.

## Scope
- Keep the existing yearly operating cash-flow chart as the default. Add an opt-in Luồng tiền tab in the same chart card.
- Native month selector includes observed months only; year view uses the exact existing observed chart totals.
- Proportional, static SVG comparison ribbons and three accessible detail buttons. A dashed deficit is a comparison gap, not a funding source. Surplus is not a wallet balance or savings deposit.
- No source tracing, savings/Forex principal reclassification, new finance storage, data fetches, dependencies, migrations, feature flags, AI egress or backend changes.
- Explicit unavailable/inconsistent/zero states. Invalid or incomplete rows must never be treated as successful partial totals.
- Theme tokens, no automatic motion, no hover dependence, no nested scroll container; current chart animation is unchanged.

## Verification
- Exact-SHA quality gate: TypeScript, ESLint, full Vitest, production build.
- Non-production fixtures: surplus, deficit, income-only, expense-only, zero, no observed months, incomplete rows. Confirm exact amounts match canonical operating chart and future months are not selectable.
- Select months/year, switch chart/flow, change Dashboard year and data readiness; no stale selected period or false zero.
- Verify light/dark, keyboard focus, touch targets, desktop and 375/390px iPhone, native scroll; no horizontal overflow. Confirm no change to the existing yearly chart summary or separate capital-flow panels.
- Browser and physical-device QA is required before release; unit/contract checks alone do not prove rendering quality.
- Rollback: revert the UI-P2 commit only; no data rollback.
