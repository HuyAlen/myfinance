-- Family Care P4: let family_care_documents also hold the vaccination record ('health-vaccines').
-- Widens one CHECK only. No data, column, grant or policy changes. Requires family-care-p0.sql
-- and supersedes the list in family-care-p3.sql (every earlier name stays allowed).
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.family_care_documents DROP CONSTRAINT IF EXISTS family_care_documents_doc_check;
ALTER TABLE public.family_care_documents ADD CONSTRAINT family_care_documents_doc_check
  CHECK (doc ~ '^(library|meals-[0-9]{4}|care-[0-9]{4}-(0[1-9]|1[0-2])|health-(growth|plans|vaccines|[0-9]{4})|image-[A-Za-z0-9_-]{1,64})$');
COMMIT;
