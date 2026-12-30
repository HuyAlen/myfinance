# Family Care P2 — daily care tracker

Adds the **Nhật ký** tab and turns **Hôm nay** into a per-child daily dashboard: meals, milk, sleep
(with a running timer), diapers, activities, a timeline and 7/30 day charts.

## Storage
Same table as P0/P1. One document per month, `care-<YYYY-MM>`, at most 6000 records.
- Each record belongs to one child. Recording several children creates several records.
- `at` is local wall time with its UTC offset (`2027-01-06T07:00+07:00`), so durations survive
  reloads and timezone changes. A sleep is stored in the month it starts and split per day on display.
- Meal records keep the dish name, so later plan or library changes never rewrite history.
- Missing values stay `null` and show "Chưa ghi nhận"; they are never counted as zero.

## Release (schema first)
1. Run `frontend/supabase/family-care-p2.sql` (after P0). It only widens the document name check;
   no data, policy or grant changes.
2. Then merge/deploy. Without it, care records cannot be saved and the app says the migration is missing.
3. To confirm:
   `select pg_get_constraintdef(oid) from pg_constraint where conname = 'family_care_documents_doc_check';`
   must include `care-`.

## Limits
A sleep lasts at most 24 hours. A sleep left running is found in the current and previous month.
No targets, recommendations or health assessment. Not part of the finance backup/restore.
