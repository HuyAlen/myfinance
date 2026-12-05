# P16 — Financial World 3D Digital Twin

## Integration and scope
- Existing authenticated /financial-world, not a new navigation destination.
- Explicitly open **Tương lai & sự kiện tài chính**; default live/history path
  keeps its authoritative loader and the same WebGL/SVG renderer. No extra
  financial requests before opening; data storage module is imported on demand.
- **Sự kiện & rủi ro**: 30-day P12 canonical forecast, upcoming pending recurring
  occurrences and dated debt/saving reference milestones; zone count badges,
  filtered lists and source links. Excludes recorded/past/unconfirmed and raw
  transactions. Milestone amounts are not assumed receipts/payments.
- **Tương lai 3D**: reuse P11 validated projection; default editable temporary
  20-year scenario, select saved P11 plans (within their actual horizon), 1/5/10/20
  year presets where valid and month slider. Clone assumptions; no save/mutation.
  Edit income/expense, growth, inflation, yield, reserve and one-off hypothetical
  purchases/receipts. P11 goals use the existing funding semantics.
- The same scene responds to reserve coverage (lake gauge), monthly change in
  projected available cash (river/weather), and cumulative funding share for due
  goals (goal gauge). Simulation labels are explicit and real asset-share labels
  are suppressed. Other regions are neutral/unknown: P11 does not model
  debt amortization, investment returns, saving account balances or projected
  net worth. No fabricated property/building count or city-growth forecast.
- Per-zone explanations are deterministic, source-based rules; existing AI
  Insights is linked for analysis. No new LLM call or autonomous advisor.
- Hidden amounts close and clear the panel, neutralize scene data and suppress
  annotations. Keyed owner/user/period scope plus before/after revision fences
  prevent mixed workspaces. Partial P11/P12/saved-plan errors remain isolated.
- No new dependency, database migration, API, finance write, or second GPU
  instance. P11 saved scenarios require the pre-existing P11 migration.

## Acceptance
Full CI on exact candidate. Authenticated Browser QA still required:
- Default live/history parity and missing historical snapshot remain correct.
- Open P16, verify 30-day due events/forecast against P12, switch selected zone,
  navigate source links, hide and re-show values; no event leak.
- Choose future; verify point values with P11 at equal assumptions; slider,
  saved-plan horizon, input validation, add/remove hypothetical event, restore
  live mode. Verify neutral unknown zones and labeled reserve/goal gauges in
  3D and SVG. No ledger mutations; scope-switch race and unavailable P11 table.
- Test iPhone widths 320/375/390/430, desktop, immersive controls, camera
  performance, reduced-motion and WebGL fallback. Unit/source tests do not
  constitute actual browser/production acceptance.


## P16.1 — Visible city evolution
The previous model changed only ratio gauges and river/weather, so users with
fully covered reserves often saw almost no visual difference at 10 years.
In simulation, replace the decorative mountains with a city district. Seven
bounded stages (contracted site, village, residential area, town, urban area,
city, developed city) share exactly the same building blueprint between WebGL
and SVG. Stage uses P11 available cash versus month zero, normalized by the
larger of absolute initial cash, initial reserve and 1,000,000 VND. Growth
thresholds are 5%, 25%, 75%, 150% and 300%; negative cash or a decline greater
than 10% produces the contracted site. Time alone does not force growth.
This is illustrative, not a property count, actual wealth or investment return.
Live/history/masked modes have no city token and keep the original mountains.
Use one bounded lazily allocated mesh kit, no new canvas or scheduling.
Unit acceptance tests actual Three.js mesh visibility/count/height, repeated
updates without allocations, P11 mapping and SVG fallback. Real-device visual
and GPU acceptance still required.
