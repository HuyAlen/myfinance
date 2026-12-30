# Annual Planner P4 — period review

Opened from "Tổng kết định kỳ" on the overview; the user's own "Tổng kết" sheet is untouched.
Month, quarter and year views are computed from the plan; nothing is re-entered. **No SQL migration.**

## Accuracy rules
- **Tasks** belong to a period by deadline and show their status now. There is no completion date,
  so this is not a record of when work was finished. Undated tasks belong to no period.
- **Habits**: cycles (day, Monday–Sunday week, calendar month) that end inside the period and are
  achieved or missed. Unfinished and future cycles are not failures.
- **Finance** comes only from saved KPI records (P3.1): one per sheet and period, never summed and
  never a live balance. Changes are shown only for the same source, reference, direction and currency.
- **Manual KPIs** have no history, so they count only for the period containing today.
- Future or empty periods read "Chưa có dữ liệu", not 0%. No composite score is calculated.
- Month 1 and Q1 are not compared with the previous year (a separate plan document).

## Saved reviews
Optional `reviews` array, one per period (at most 17), owned by the account's plan for that year.
Figures are captured on first save and kept until the user ticks "Cập nhật số liệu" or marks the
period reviewed. A reviewed period is read-only until reopened; only its latest version is kept.
Finance lines are hidden in another household workspace. Writes use the revision guard and refuse
to replace a review that changed elsewhere.

## Carry forward
Only the deadline of chosen tasks changes, after confirmation, within the plan year. The old date
is kept in `carriedFrom`, so the earlier period still counts the task as carried, not done.

## Size
Text fields are limited to 2,000 characters each, inside the existing 500 kB document cap. Filling
every field of all 17 reviews and many sheet notes can reach the cap; the save is then refused and
the stored plan is unchanged.
