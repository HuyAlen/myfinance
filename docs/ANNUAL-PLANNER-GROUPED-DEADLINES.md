# Annual Planner — Deadline groups

- Overview deadline tracker defaults to **Theo mục tiêu**: one collapsible
  section per matching sheet, in the user's sheet order, with sheet color,
  matched-task count and (when nonzero) overdue count. Empty groups do not
  appear. Every matching group is visible even if another has many tasks.
- Within each group, preserve the existing filtered deadline/priority order,
  show the first eight tasks, and offer **Xem thêm** for that group. Collapse
  and pagination are view-only; changing any filter resets the group display.
- **Theo hạn** preserves the previous global deadline order and pagination.
  Colored sheet badges replace plain small labels in that view.
- Individual sheet task lists remain compact without duplicate sheet names.
  All checkboxes, notes, deadline labels, priorities, status and edit/delete
  actions use the existing task list and handlers.
- Day/month/date, sheet, status and search filters and counts remain unchanged.
  No storage, database, or dependency changes.

Acceptance: verify grouping and per-group pagination with >8 tasks in one
sheet and another matching sheet, reordered sheets, filters, collapse/expand,
flat deadline view and color badges; verify narrow mobile wrapping and task
actions. Render/contract tests do not replace real browser/device acceptance.
