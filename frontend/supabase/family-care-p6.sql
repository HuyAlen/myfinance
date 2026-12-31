-- Family Care P6: let family_care_documents also hold 'expenses', which stores only links and
-- allocations between finance transaction ids, category ids, goal/saving ids and children.
-- No amounts are authoritative here. Widens one CHECK only: no data, column, size limit,
-- grant or policy changes. Requires family-care-p5.sql; every earlier doc name stays allowed.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.family_care_documents DROP CONSTRAINT IF EXISTS family_care_documents_doc_check;
ALTER TABLE public.family_care_documents ADD CONSTRAINT family_care_documents_doc_check
  CHECK (doc ~ '^(library|meals-[0-9]{4}|care-[0-9]{4}-(0[1-9]|1[0-2])|health-(growth|plans|vaccines|[0-9]{4})|development|expenses|image-[A-Za-z0-9_-]{1,64}|photo-[A-Za-z0-9_-]{1,64})$');
COMMIT;

-- Verification (read only). Expect: allows_expenses = true, keeps_photo = true,
-- size_check_unchanged = true, rls = true, anon_select = false.
SELECT
  pg_get_constraintdef(d.oid) LIKE '%|expenses|%' AS allows_expenses,
  pg_get_constraintdef(d.oid) LIKE '%photo-%' AS keeps_photo,
  pg_get_constraintdef(s.oid) LIKE '%420000%' AS size_check_unchanged,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.family_care_documents'::regclass) AS rls,
  has_table_privilege('anon', 'public.family_care_documents', 'SELECT') AS anon_select
FROM pg_constraint d, pg_constraint s
WHERE d.conrelid = 'public.family_care_documents'::regclass AND d.conname = 'family_care_documents_doc_check'
  AND s.conrelid = d.conrelid AND s.conname = 'family_care_documents_document_check';
