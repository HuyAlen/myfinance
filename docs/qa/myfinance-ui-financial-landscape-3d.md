# Financial Landscape 3D
- Replaces Financial World navigation tiles at the existing /financial-world route.
- One isometric SVG landscape with eight native, selectable metric regions.
- No new packages, migrations, data mutations or public financial information.
- Current balance sheet (wallets, savings, investments including Forex, debt) is independent of the selected period. Operating flow uses the global period, excluding internal transfers and capital movement. Goal progress is cumulative, weighted by target. Budget status is available only for full month mode.
- Owner-scoped, paginated existing finance reads; scope verification before/after load, keyed remount on scope or date change, stale completion cancellation and retry. Missing/error state uses placeholders; no fictional zero values. Hide option masks metrics and status-driven colors.
- SVG art is illustrative, not proportional to wealth. River tint indicates sign of operating flow. Beacon indicates exceeded monthly budget. No continuous animation or WebGL.
- Existing routes and sidebar/header/mobile navigation retained. The 3D look is isometric SVG (not a free-rotating WebGL scene).
- QA: TypeScript, ESLint, Vitest, production build, manual authenticated desktop/iPhone checks for layout, period changes, negative cash flow, household switching, failed loads and masking. Do not claim manual browser checks until executed.
