# Annual Planner P1 — dashboard, KPI, deadline tracker

P0 authenticated route and persistence remain unchanged. P1 is a UI and pure-domain change; no new table, SQL migration, ledger change, finance connection, or personal plan data in Git.

- Annual progress uses verified done work divided by max(entered, planned) **per sheet**, summed across sheets. Missing detail is explicitly shown and isn't treated as completed. No denominator displays a dash; actual completion count is done / entered, separate from annual plan progress.
- KPI fields retain the P0 JSON v1 contract. Optional `metricDirection` defaults to at-least, or can use at-most (upper limit). Quick editing uses existing revision-guarded persistence. Numeric comparison accepts unambiguous numbers (decimal comma/dot, up to two decimals) or percentages with matching units. Text, empty values, ambiguous grouping and unit mismatches stay manual; no arbitrary percentage. Upper limits/non-positive targets get a threshold result without a misleading ratio. KPI summary divides achieved by numerically measured KPIs, not all goals.
- Deadline buckets: overdue (< local today), due today, tomorrow through +7 days, later, undated, done. A completed task is never overdue. Local calendar day updates on visibility change and once a minute. The month timeline groups by due month (done/total, not historical completion month). Filter by deadline/status, sheet, due month and accent-insensitive text. Show first eight matching details, then load more from the already-loaded workbook. Quick overview cards navigate to their corresponding filters.
- Existing sheet CRUD, CSV import and date format remain. Editing tasks from the tracker keeps the overview context. P1 is responsive with desktop cards/table and mobile cards, 44px controls, no additional floating surface.

## Acceptance
- Unit tests cover incomplete plans, empty denominators, numeric KPI thresholds and format validation, backwards compatibility, deadline/calendar boundaries, filters and due-month grouping.
- Verify UI with fixture data: filters, KPI save/reload, completion updates, and responsive widths 320/375/390px.
- P0 migration must already be applied on production. P1 requires no additional migration. Test a real signed-in account and iPhone Safari before declaring production device acceptance.
- Habit tracking, reminders/notifications and wallet sync remain future phases.
