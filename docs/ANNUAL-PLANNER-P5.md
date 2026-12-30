# Annual Planner P5 — reminders

In-app only. Nothing is sent while the app is closed: there is no push, cron job or external
service. **No SQL migration.** Reminders are derived; nothing is checked in, closed or changed.

## Rules
- Plans read: the current and previous calendar year, saved plans only. A future year's plan is
  not reminded about until it starts. Overdue work older than the previous year is not listed.
- Tasks: not done and overdue, due today, or due within 3 or 7 days (default 7).
- Habits: the current day, week or month is short of its target.
- KPI (linked KPIs of the active workspace, from saved records only): no record this month once
  within the lead time of month end; a tracked flow KPI whose last month has no closing record.
  Manual KPIs are not reminded.
- Review: the most recently ended month, quarter and year that had planned or recorded activity
  and is not marked reviewed.

## Surfaces
- "Hôm nay" on the overview (all but upcoming), grouped by sheet.
- The bell, under "Kế hoạch cá nhân". Read state reuses the existing per account and workspace
  list on this device; it does not sync between devices.
- Links: `/annual-planner?year=&focus=task|habit|kpi|review&id=`.
- Settings → Thông báo: one switch per group and the lead time, synced in account metadata.

## Freshness
Plans are shared in memory between the bell and the overview, updated on each save in this tab,
and re-read on focus after five minutes. There is no polling or realtime subscription.
