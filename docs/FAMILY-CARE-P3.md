# Family Care P3 — growth and health tracker

Adds the **Sức khỏe** tab (growth, health journal, medical visits, medicines) and optional birth
details on child profiles. **Hôm nay** shows one card per child, today's menu and upcoming
follow-up visits.

It records and displays what the parent typed. No percentiles or growth standards, no diagnosis,
severity, dose calculation, reminders or advice, and nothing is sent to AI or third parties.

## Storage
Same table and owner-only RLS as P0–P2.
- `health-growth` — measurements (all years).
- `health-plans` — illness episodes and saved prescriptions.
- `health-<YYYY>` — symptom logs, medical visits, doses given.

At most 6000 records per document. Health documents are loaded whole when the page opens.
- A prescription never creates a dose; each dose is recorded by hand and keeps the medicine name.
- Deleting an episode or prescription keeps the records that pointed to it.
- Missing measurements stay empty and show "Chưa ghi nhận", never zero.
- Birth details are optional fields inside the existing `library` document.

## Release (schema first)
1. Run `frontend/supabase/family-care-p3.sql` (after P0 and P2). It only widens the document name
   check; no data, policy or grant changes.
2. Then merge/deploy. Without it, health records cannot be saved and the app says the migration is missing.
3. To confirm:
   `select pg_get_constraintdef(oid) from pg_constraint where conname = 'family_care_documents_doc_check';`
   must include `health-`.

Rolling back the app is safe: earlier versions never read `health-*` documents, and they ignore the
new birth fields without removing them.

## Limits
Input bounds only catch typing and unit mistakes (weight 0.2–200 kg, height 20–230 cm, head
15–80 cm, temperature 30–45 °C). WHO percentiles, Z-scores and corrected age are left for P3.1.
Not part of the finance backup/restore.
