# Annual Planner — Compact Habit Tracker

- Keep the existing fixed Overview and Habits tabs and sheet ordering.
- Use a compact toolbar with period navigation, check-in/achieved-cycle/habit counts, goal and cadence filters, and a create action. Counts reflect the filtered set.
- In Day view, group compact checkbox rows by sheet order. Each group can be collapsed; view/filter changes reopen the groups. Show all matching habits (existing limit 30), without the old eight-item pagination.
- Week and Month views retain the full per-habit check-in calendar; no dates are removed. Respect actual calendar boundaries, target clipping, check-in history, and scheduled dates. A future date cannot be checked in.
- Keep edit/delete actions, cycle progress, streaks, and all existing persistence and conflict handling. The create action uses the selected goal and cadence as the editor defaults.
- Desktop uses responsive group/card columns; small screens use a single column, wrapping controls and 44px-high check-in targets. No new dependencies, database changes, or data migration.

Acceptance: verify Day, Week and Month at 320/375/390px and desktop widths, long habit names, all 30 habits grouped, filter counts, group collapse, check-in/undo, disabled future dates, and create/edit/delete. Synthetic render tests and HTTP smoke do not substitute for this browser/device acceptance.
