# Annual Planner manual KPI (P5.2A)

- `metricUnit` is an optional field on a sheet in the version-1 plan JSON: number, times, days,
  hours, percent, vnd or text. No migration. Older plans have none and are never rewritten.
- Without a unit only plain numbers and `%` are evaluated. Thousands separators are read only for
  a confirmed VND KPI. The editor may suggest a unit; the user has to confirm it.
- Statuses: not set, text, current missing, target missing, wrong format, different units, year
  not started, not achieved, achieved (labelled "Vượt mục tiêu" or "Vượt giới hạn" when past the
  target). An empty cell is never zero, and a year that has not started neither passes nor fails.
- The stored text is kept as typed; formatting is display only.
