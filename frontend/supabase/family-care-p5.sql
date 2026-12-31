-- Family Care P5: let family_care_documents also hold the development record ('development') and
-- full-size album pictures ('photo-<id>', up to 420 KB). Widens two CHECKs only. No data, column,
-- grant or policy changes. Requires family-care-p0.sql and supersedes the name list in
-- family-care-p4.sql (every earlier name stays allowed).
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.family_care_documents DROP CONSTRAINT IF EXISTS family_care_documents_doc_check;
ALTER TABLE public.family_care_documents ADD CONSTRAINT family_care_documents_doc_check
  CHECK (doc ~ '^(library|meals-[0-9]{4}|care-[0-9]{4}-(0[1-9]|1[0-2])|health-(growth|plans|vaccines|[0-9]{4})|development|image-[A-Za-z0-9_-]{1,64}|photo-[A-Za-z0-9_-]{1,64})$');
ALTER TABLE public.family_care_documents DROP CONSTRAINT IF EXISTS family_care_documents_document_check;
ALTER TABLE public.family_care_documents ADD CONSTRAINT family_care_documents_document_check
  CHECK (
    jsonb_typeof(document) = 'object' AND document ? 'version'
    AND document->'version' = '1'::jsonb
    AND octet_length(document::text) <= CASE WHEN doc LIKE 'image-%' THEN 70000 WHEN doc LIKE 'photo-%' THEN 420000 ELSE 3000000 END
  );
COMMIT;
