# MYFINANCE-UI-P5 — Financial World 3D

Baseline: 7add7f6b7d8b872fbf4122f2cf3acf7086889828 (UI-P4 merge).

## Scope
- Authenticated /financial-world route inside the existing AppShell, accessible from desktop Sidebar and mobile Thêm. Four primary mobile routes and account utilities are unchanged.
- Six selectable isometric SVG districts: Wallets, Savings, Investments, Budgets, Overview, Goals. Each native button selects a district, displays its description and provides a real link to the existing route. A list mode provides direct navigation without illustrations.
- Static illustrative geometry, not live financial data or real 3D/WebGL. No new finance reads or writes, data aggregation, invented amounts, packages, storage, backend, migration, or AI privacy changes. Normal shared-shell behavior remains unchanged.
- Responsive two/three-column world, existing single scroller, native keyboard selection, explicit state and text, 44px minimum targets, theme tokens and reduced-motion-safe decoration.
- Update mobile destination registry/order and Vietnamese route audit to include the new route; keep existing destination coverage intact.

## QA
- Same-SHA TypeScript, ESLint, Vitest and Next.js build.
- Verify all six routes, direct URL while signed out, signed-in shell, desktop sidebar active/collapsed state, mobile Thêm selected route and back navigation, preserved date-filter behavior.
- Desktop/375/390px iPhone: select all districts and list mode with keyboard and touch, focus visibility, scroll/no horizontal clipping, light/dark/seasonal/reduced motion. Check links load real modules and no visual scale is represented as financial data.
- No test writes to production records. Authenticated browser/device smoke remains a required separate gate. No production migration.
- Rollback: revert only UI-P5 commit and redeploy; no data rollback.
