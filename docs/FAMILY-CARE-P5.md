# Family Care P5 — development milestones and memories

Adds the **Phát triển** tab (overview, timeline, album, observation ideas), a short milestone strip on
**Hôm nay**, and development links and corrected age on **Hồ sơ**.

It records what a parent observed. There is no score, ranking, delay warning, reminder or streak.

## Records
- Milestone: one per child. Name, category (six groups or a typed one), status
  (not recorded / emerging / achieved), first observed and achieved dates, note, up to 6 photos.
- Memory: shared by one or more children. Title, date, type, description, photos, optional link to a
  milestone. Deleting the milestone only removes the link.

## Age
Chronological age from the birth date. Corrected age only when birth date and gestational age are
recorded, the child was born before 37 weeks and is under 2 years old; it counts back from 40 weeks.
- Preterm below 37 weeks: <https://www.who.int/news-room/fact-sheets/detail/preterm-birth>
- Subtract from 40 weeks, first 2 years:
  <https://www.healthychildren.org/English/ages-stages/baby/preemie/Pages/Corrected-Age-For-Preemies.aspx>

## Observation ideas
A shortened, unofficial Vietnamese translation of selected items from CDC "Learn the Signs. Act
Early." checklists: <https://www.cdc.gov/act-early/milestones/index.html> (age pages updated
16 May 2026, read 31 December 2026). Each CDC age lists what 75% or more of children can do by then.
The gross/fine motor and self-care grouping is the app's own. CDC does not endorse the app, and the
ideas are not a screening tool. The translation has not been reviewed by a clinician.

## Photos
Redrawn in the browser before upload (removes EXIF, including location): a thumbnail
(`image-<id>`) and a full picture up to 1600px (`photo-<id>`) loaded only in the viewer. Stored in
the same owner-only table as the rest of Family Care, never at a public URL. A picture is deleted only
when no record shows it. Cancelled forms upload nothing. Limits: 6 per record, 500 in total (about
200 MB of database space at the maximum).

## Release (schema first)
1. Run `frontend/supabase/family-care-p5.sql` (after P0–P4). It widens the document name check and the
   size check; no data, policy or grant changes.
2. Then merge/deploy. Without it, P5 records cannot be saved and the app says the migration is missing.
3. To confirm:
   `select conname, pg_get_constraintdef(oid) from pg_constraint where conname in ('family_care_documents_doc_check', 'family_care_documents_document_check');`
   The first must include `development` and `photo-`, the second `420000`.

Rolling back the app is safe: earlier versions ignore `development` and `photo-*`. Do not re-run an
older migration afterwards: P4 and earlier define a narrower name check and would fail on P5 rows.
