# Annual Planner P2 — Habit Tracker

P2 adds the Thói quen tab alongside Tổng quan and all goal sheets. The dashboard includes a compact habit summary, and each goal sheet links to its own filtered habits. No data is seeded or inferred from the user's goals.

- Create, edit and delete up to 30 habits per year, each assigned to an existing sheet. A habit has a title, daily/weekly/monthly cadence, goal number of distinct days, start date and optional end date in the plan year.
- Navigate Day / Week / Month, choose an anchor date, return to today, filter by goal, check in or undo a recorded day. A calendar day is recorded at most once. Future days, out-of-year days and days outside a habit's scheduled window cannot be checked in through the app.
- Weekly goals count distinct days Monday–Sunday; monthly goals count distinct days in the calendar month. Daily goals are one day. Goal counts are capped only if the period itself has fewer eligible dates (year/start/end boundaries or shorter months). Progress uses the habit's own cadence at the selected date, not the selected view's span. View-level check-in counts use the selected range.
- An unfinished current period is not counted as a miss. The streak measures consecutive achieved periods within the plan year, computed as of today or the habit end date. Frequency, target and start date cannot be edited while there is recorded history. An end date must not erase history; deletion is explicit and confirmed.
- Habit results stay separate from work progress, deadlines, financial KPI and financial transactions. The P1 calendar and deadline tracker remain intact.
- An optional `habits` array extends the existing JSON v1 plan document; old plans remain valid. Existing owner-scoped RLS, 500 kB document cap and compare-and-swap saves apply. The CSV starter cannot overwrite habits; deleting a sheet explicitly removes its linked habit history. No new SQL migration is needed after P0.
- Local date (device time zone) defines today; date-only arithmetic avoids UTC-day drift. A past/future selected year starts at its nearest date to today. Check-in is not a server-attested record of physical activity.

## Verification
- Domain, storage and UI-contract tests: validation, week/year boundaries, leap dates, targets, streaks, future locks, compatibility, cascade, owner/year and revision conflicts.
- Verify responsive desktop and iPhone-sized mobile layouts with synthetic plans, creation/editing, check-in/undo, persistence and switching year/filter.
- No production account/DB mutation is required for the P2 release. Real iPhone Safari and authenticated production acceptance remain separate.
