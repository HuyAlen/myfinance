# Annual Planner P0

## Scope
- Authenticated route: `/annual-planner`. Desktop sidebar and mobile More menu.
- Read-only overview tab; editable sheets and goals, color, order, optional planned item count and manual metric fields; tasks support due date, priority, status and note. Delete operations require confirmation. Year selector isolates workbooks.
- Desktop task grid and phone-size cards; horizontally scrolling sheet tabs, 44px tap targets, existing safe-area modal infrastructure. The financial period control and floating finance action are suppressed on this route only.
- Only entered task details contribute to completion counts. Planned item totals from a partial CSV remain separately identified.
- CSV import supports the overview export format ("Mục tiêu", "Đích cuối YYYY", "Việc xong", "Tổng việc"; optional metric and pending-task sections), in the matching year. Import is available only when there are no goal/metric/task values; confirmation replaces existing empty sheets. Unknown completed task aggregates are rejected rather than invented. No personal workbook is seeded into source.
- P0 does not include habit tracking, automatic metric calculations, finance wallet binding, reminders, full workbook import/export or review automation.

## Release
1. Review and run `frontend/supabase/annual-planner-p0.sql` on an isolated database first. Apply to the intended Supabase database via the existing authorized migration process before exposing the page. No ledger tables are altered.
2. Verify same-account read/insert/update, other-account denial, anon denial, revision conflict handling, and tenant isolation. The key is (authenticated user, year), intentionally independent of the shared household scope. The UI sends conditional revision updates.
3. Deploy the frontend only after the schema and CI are ready. Existing finance data backup/restore does not include this new personal workbook; do not present it as covered by financial backups.
4. Sign in, choose a year, create or import an empty workbook, enter one task, save, reload, switch year, then verify from an independently signed-in account. Verify mobile Safari on a real iPhone before claiming device acceptance.

Local UI mode (development only) uses a per-test-user/year local storage fixture, never Supabase. Production data requires a valid session and the migration, with no silent local fallback. This change does not apply anything to a live database.
