# Family Care P0 + P1 — child profiles and meal planner

Route `/family-care` with four tabs: Hôm nay, Thực đơn, Kho món ăn, Hồ sơ.

## Storage
One table, `public.family_care_documents` (`frontend/supabase/family-care-p0.sql`), owner-only RLS for
select/insert/update/delete, never shared with the household.
- `library`: children, foods, categories, templates.
- `meals-<year>`: meal entries. Each stores the child ids and food name at planning time, so a child
  added later or a removed dish never changes history.
- `image-<id>`: one thumbnail (JPEG data URL, at most 60k characters). No storage bucket, no public URL.

Saves compare `revision`; a second device gets a conflict and the latest data is reloaded.
Copies save destinations before sources, so a partial failure can duplicate but not lose a meal.

## Release (schema first)
1. Run the SQL on the Supabase project. It only creates the new table.
2. Then merge/deploy. Without the table the page shows a "not activated" state and writes nothing.
3. Sign in with two accounts and confirm neither sees the other's data.

## Limits
Allergy warnings only match words the parent typed; they never state a dish is safe. Replaced photos
leave their old row behind. Family data is not part of the finance backup/restore.
