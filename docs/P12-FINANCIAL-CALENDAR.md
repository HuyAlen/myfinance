# P12 Unified Recurring & Financial Calendar V2

One existing /recurring route, three tabs. Default remains existing recurring
manager. New tabs lazy-load only when opened and share a scoped read-only snapshot.
Calendar is a Monday-first month grid, linked to the global date filter, with
day detail, filters and actual transaction links. The existing schedule manager
remains the only entry point for recording an occurrence. Calendar's "Mở định kỳ"
focuses the corresponding schedule; it never auto-records a specific occurrence.
Existing recurring editor/confirmation and ledger boundary are preserved.

## Financial semantics
- Recurring plan status is derived from canonical category/type occurrence
  reconciliation. Paid periods retain their planned date; actual transactions
  appear on their actual dates. Monthly actual totals use transaction rows only,
  not the planned status records. "Past unconfirmed" is intentionally not an
  assertion of overdue/unpaid, because no durable skip/execution receipt exists.
- Debt due date and savings maturity are reference milestones, outstanding
  debt/current saving balances, not inferred cash payments or settlements.
- P11 saved plans are opt-in and separately scoped. Only month offsets exist;
  resolve relative to current month and display separate month-level assumptions.
  No invented day, no inclusion in actual calendar/forecast totals. Goal amounts
  are current targets, not inflation-adjusted projected prices. Missing P11
  migration errors stay within the scenario section.
- Daily cash forecast uses the canonical Dashboard cash-flow engine,
  current spendable wallets, valid unrecorded recurring occurrences only.
  No replay of actual transactions. Shared recurrence expansion preserves
  original monthly/yearly anchors even when the first effective date is clamped.
  7/30/90 day horizon is inclusive of today plus the selected days. Empty days
  carry the last balance. No historical wallet reconstruction.
- Full ledger read is needed for legacy anchors and reconciliation. Use
  existing complete-row scoped APIs and revision guard. No new database
  table, migration, RPC, realtime subscription type, or ledger mutation.
- No automatic reminders, debt amortization, settlement, or cross-session
  atomic idempotency added; existing recurring recording behavior remains.

## Acceptance
Run Full CI for exact candidate. Authenticated browser acceptance: original
CRUD/actual flow, calendar month navigation and day filter, actual links,
schedule handoff, debt/maturity references, optional P11 scenario, 7/30/90
forecast, scope switch, mobile 320/375/390/430px, desktop, no horizontal
page overflow, exact currency display. Verify Dashboard forecast parity
on same data and no ledger mutations. Browser QA and live Supabase are
not claimed by unit/source-contract tests.

## Calendar-first refinement
- The month grid now contains event names and abbreviated VND amounts in each day; two previews per date plus an additional-count indicator keep phone cells compact.
- Default Kế hoạch view includes recurring occurrences (including completed ones) and dated debt/saving milestones. Actual transactions are an explicit optional filter, with distinct TT prefix. Other existing filters remain available.
- Selecting a date expands full event details and existing navigation actions in the same calendar, immediately after its week. No separate full-month transaction/event agenda. Full exact VND is available there; cell abbreviations are display-only. Month-only P11 scenarios remain a separate subsection inside the calendar, not fictional dated events.
- Monthly KPIs follow the selected layer (all-month totals, not selected-day totals). The ledger and cash-flow engines, RLS and migration contracts are unchanged.
- Verify mobile 320/375/390/430px, crowded days, no-event days, all filters, opening/closing a day, month changes, long titles, large amounts, and original links. Automated presentation contracts do not prove browser layout.

## Anchored day popup refinement
Selecting a date now opens a non-modal, portaled dialog anchored to the actual
clicked day button, with a directional arrow when there is room. Calendar rows
never expand to accommodate details. Use measured scroll-container/visual
viewport bounds, horizontal clamping, vertical flipping, and a capped scrollable
surface; only on very short screens may the popup overlap the date without an
arrow. Keep selection highlight and all existing exact values/navigation actions.
Click another date, click outside, close, Escape, change filter/month, or scroll
its anchor out of view to dismiss/switch. Explicit close/Escape restores focus.
Do not introduce new dependencies, finance writes, or database migration.
Geometry/source tests cover 320–430px widths and short viewports, but actual
Safari/iPhone and authenticated browser acceptance remains required.
