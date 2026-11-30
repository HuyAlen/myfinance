# Financial Landscape — selected-region mobile detail hotfix

Baseline: 065b5ffbac535e4fe6fc72f74b0368417fcaa8fc (P10.6).

## Bug and fix
- Reported iPhone portrait screenshot: the liquidity detail copy was squeezed into a narrow strip by the two intrinsic-width action buttons; the amount and description wrapped excessively.
- Mobile-first grid: full-width detail copy, two equal action columns, single column below 340px content width. Native legend expands across the grid, in normal flow. Desktop compact horizontal layout and anchored legend are retained only when the viewport is at least 64rem wide and 43rem high and the content container is at least 640px wide.
- Retain live-region copy, active metric, navigation link, native details, all effect controls, timeline/immersive behavior, financial/hidden/historical semantics and existing scroll owner. No data, engine, dependencies or backend changes.

## Verification
- New five regression tests (source and SSR fixtures) cover the layout guards and exact liquidity, masking and historical navigation.
- Local headless Chromium layout fixture using the same detail-grid CSS declarations and representative liquidity copy passed at 320, 375, 390, 430, 844x390, constrained 1024, 1280 and 1440px viewports: full-width narrow text, >=44px controls, contained open legend, no horizontal overflow; desktop popover retained. This was an isolated layout fixture, not the full Next.js app or an iPhone Safari test.
- Full CI on exact candidate SHA before merge. Post-merge authenticated physical-iPhone portrait/landscape check: select all regions, verify text and amounts, open/close legend, choose effects, follow link/back, verify 2.5D/3D and immersive. Desktop wide and narrow-sidebar check. No production writes.
