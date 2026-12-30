# Annual Planner — Compact Habit Tracker

- Keep the existing fixed Overview and Habits tabs and sheet ordering.
- Use a compact toolbar with period navigation, check-in/achieved-cycle/habit counts, goal and cadence filters, and a create action. Counts reflect the filtered set.
- In Day view, group compact checkbox rows by sheet order. Each group can be collapsed; view/filter changes reopen the groups. Show all matching habits (existing limit 30), without the old eight-item pagination.
- Week and Month views retain the full per-habit check-in calendar; no dates are removed. Respect actual calendar boundaries, target clipping, check-in history, and scheduled dates. A future date cannot be checked in.
- Keep edit/delete actions, cycle progress, streaks, and all existing persistence and conflict handling. The create action uses the selected goal and cadence as the editor defaults.
- Desktop uses responsive group/card columns; small screens use a single column, wrapping controls and 44px-high check-in targets. No new dependencies, database changes, or data migration.

Acceptance: verify Day, Week and Month at 320/375/390px and desktop widths, long habit names, all 30 habits grouped, filter counts, group collapse, check-in/undo, disabled future dates, and create/edit/delete. Synthetic render tests and HTTP smoke do not substitute for this browser/device acceptance.

### Balanced full-width layout (second polish)

The initial side-by-side goal panels left large empty areas when groups had
different numbers of habits. Each goal now occupies its own full-width
section with a tinted header and matching left accent. Day rows use two
columns only when the *group's actual content width* is at least 1080px;
otherwise they are a single list. An odd final habit spans the full row at
that breakpoint so it doesn't leave an empty half-card.

Each day habit uses the available row width, not the viewport: at 520px
and wider, check-in, identity/cadence, cycle progress, and actions are
aligned on one row. Smaller cards place progress and actions beneath the
title while keeping 44px buttons. Explicit grid areas avoid competing
column-span/column-start utility declarations. Completed check-ins are
tinted; locked future check-ins are readable without making them actionable.
The period calendars retain all dates, responding to actual group width.
No calculation, check-in eligibility, persistence, or schema changes.

Verification includes render checks for 27 items, odd group tails, future
check-in locks, clipped short-week targets, and existing week/month
calendars. Generated CSS and responsive browser acceptance are distinct:
real desktop/iPhone visual testing is still necessary.
