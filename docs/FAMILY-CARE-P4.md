# Family Care P4 — vaccinations, appointments and UI polish

Adds the **Tiêm chủng** tab, appointment reminders in the bell and on the Annual Planner calendar, and
a tidier layout across every Family Care tab.

It records what the parent typed. It never suggests a vaccine, a schedule or a treatment and never
marks a shot as given by itself.

## Records and status
One record per child and shot: name, dose, place, planned date and time, date given, note.
Status is derived from those dates only: given; passed the planned date (unmarked); within 30 days;
later.

## Reminders without copies
The bell and the calendar read the family records directly. Vaccinations and follow-up visits are
announced within the account's Annual Planner lead time (3 or 7 days) and stay while a shot is
overdue. Follow-ups come from visits dated this year or last year on pages other than Family Care.
There are no push notifications.

## Storage
Vaccinations live in `health-vaccines`, under the same owner-only RLS as the rest of Family Care.
Legacy `care-*` rows are not read or written.

## Release (schema first)
1. Run `frontend/supabase/family-care-p4.sql` (after P0 and P3). It only widens the document name
   check; no data, policy or grant changes.
2. Then merge/deploy. Without it, vaccinations cannot be saved and the app says the migration is missing.
3. To confirm:
   `select pg_get_constraintdef(oid) from pg_constraint where conname = 'family_care_documents_doc_check';`
   must include `health-(growth|plans|vaccines|`.

Rolling back the app is safe: earlier versions ignore `health-vaccines`.
