# Immersive Financial Landscape P2
- Baseline: e64cb6f93ba6389721db8a3cc90e128b638cbb7b.
- Replace full-width overlay grid and numeric markers with small native labels anchored by leader lines to artwork; constrain scene width to 1060px and compact heading/detail.
- Rework isometric landscape: layered terrain, faceted mountain, lake, forest, investment plots, bridge, home and goal flag.
- Liquidity gauge, ten forest slots and ten investment slots encode their share of total current assets, not arbitrary absolute values. Exact share labels accompany rounded slots. Non-liquid legacy wallet assets may remain outside the visible three groups. Negative/invalid/zero denominator -> unknown visual share. Hidden/unloaded -> neutral visual state with no amount or derived geometry.
- Goal progress has a bounded progress indicator; operating cash flow controls river tint and bounded reduced-motion-safe animation.
- Container-width responsive layout; below 880px content width labels become a native two-column grid (one column on narrow devices). Native controls, 44px touch target, keyboard/forced-colors retained.
- Existing data loader, canonical finance math, scope and period unchanged. No migrations, new dependencies or production writes.
- QA: full Quality Gate plus desktop/mobile authenticated visual review (not inferred from unit tests). Test 0 assets, negative net worth, very large values, hidden state, period changes, dark mode and resize.
