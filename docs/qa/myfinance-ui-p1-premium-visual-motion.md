# MYFINANCE-UI-P1 — Premium Visual & Motion System

Baseline: `546debf45827e686d995b915792126f394fe3979`. Independent presentation-only change; P0.3 recurring is deliberately excluded.

## Scope
- Reusable theme-aware CSS tokens and explicit opt-in markers on wallet, savings and budget entity cards, icon surfaces and existing progress fills.
- Static 2.5D surface sheen; decorative icon lift only on fine-pointer desktops with motion enabled. Touch/OS reduced motion uses the current values immediately.
- Shared AppModal panel opacity entry only on fine-pointer desktops with motion enabled.
- Preserve existing Dashboard motion, seasonal chrome, dark-mode ownership, action menus, scroll owners, focus rings, status colors and all financial values.
- No dependency, lockfile, backend, database, AI egress, feature flag or recurring change. True WebGL 3D and Financial World are separate phases.

## Release verification
- Run the repository's existing PR Quality Gate (locked dependencies, TypeScript, ESLint, Vitest, build).
- On a non-production test account/fixture, verify Wallets, Savings, Budgets in light and dark modes: long names, negative/zero amounts, highlighted cards, zero and full progress, over-budget status and unchanged action menus.
- Compare progress text and underlying displayed amounts before/after period or fixture changes. Verify no synthetic values or count-up.
- Desktop: verify hover icon lift, modal open/Escape/click outside and keyboard focus, without card movement or menu stacking regression.
- iPhone Safari/PWA, 375px and 390px: scroll, menu, touch controls, viewport and modal behavior, no nested scrolling or sticky hover.
- Enable OS Reduce Motion on desktop and mobile and confirm that the new effects stop.
- Confirm Dashboard seasonal artwork and existing chart animation are unchanged. Review screenshots before merge.
- Rollback: revert the UI-only commit; no migrations or data rollback needed.

The source contract tests do not establish real-browser performance or accessibility. Those require browser/physical-device verification before release.
