# MYFINANCE-UI-P4 — Financial Goals Experience

Baseline: b93f614be7762b1c86e634d5b936be57802c06ce (UI-P3). Independent presentation-only scope, P0.3 recurring remains excluded.

## Scope
- A compact journey of four selectable milestone chips (25%, 50%, 75%, 100%) on each existing Goals card. The default selection is the next unreached milestone, or 100% when funded. Show amount still needed for the selected milestone, rounded up to whole VND for display.
- Derive current attainment directly from the canonical effectiveCurrentAmount and targetAmount, never the rounded progress percentage. Attainment can regress on withdrawal, and no permanent rewards are recorded. Existing goal badge, forecast and progress semantics stay unchanged; the new journey explains the distinction between exact milestones and rounded percentages.
- Unavailable/loading/error/invalid amounts cannot certify an achievement. Existing cached goal values and CRUD are preserved.
- Theme-aware embossed chips; actual CSS perspective tilt only on decorative icons with fine-pointer and no-reduced-motion preference. No full-card transforms, new scrolling containers, autonomous animation, confetti, or dependencies.
- Native keyboard/touch selection, 44px milestone targets, descriptive goal edit/delete labels, explicit reached/pending icon and spoken state. No changes to goal funding, savings links, storage, database, backend, AI privacy, or recurring logic.

## Verification
- Exact-SHA TypeScript, ESLint, full Vitest and production build.
- Fixtures: zero, each milestone boundary, 99.5% rounded to 100%, completion, overfunded, withdrawal back below milestone, fractional thresholds, invalid target/current, initial loading and refresh error. Validate manual and linked saving amounts against canonical funding snapshot.
- Select each chip with mouse, keyboard, touch. Realtime balance change must refresh attainment and selected detail; changing target must recalculate thresholds. No persistent achievement state.
- Verify 375/390px iPhone and desktop, long names and large values, light/dark, reduced motion and forced colors. Check goal create/edit/delete and savings linking using authorized test fixtures, not production data.
- Actual browser/device QA and authenticated smoke remain required before release. Source/SSR tests do not establish real rendering quality.
- Rollback: revert UI-P4 commit only. No database rollback required.
