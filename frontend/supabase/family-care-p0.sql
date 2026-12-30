-- Family Care P0/P1: private per-login documents (children, foods, meal plans).
-- Additive only. Not shared with a household and not linked to any ledger.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE IF NOT EXISTS public.family_care_documents (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- 'library', 'meals-<year>' or 'image-<id>'
  doc text NOT NULL CHECK (doc ~ '^(library|meals-[0-9]{4}|image-[A-Za-z0-9_-]{1,64})$'),
  document jsonb NOT NULL CHECK (
    jsonb_typeof(document) = 'object' AND document ? 'version'
    AND document->'version' = '1'::jsonb
    AND octet_length(document::text) <= CASE WHEN doc LIKE 'image-%' THEN 70000 ELSE 3000000 END
  ),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (user_id, doc)
);
ALTER TABLE public.family_care_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.family_care_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.family_care_documents TO authenticated;
GRANT UPDATE (document, revision) ON TABLE public.family_care_documents TO authenticated;
DROP POLICY IF EXISTS family_care_select ON public.family_care_documents;
CREATE POLICY family_care_select ON public.family_care_documents FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS family_care_insert ON public.family_care_documents;
CREATE POLICY family_care_insert ON public.family_care_documents FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND revision = 1);
DROP POLICY IF EXISTS family_care_update ON public.family_care_documents;
CREATE POLICY family_care_update ON public.family_care_documents FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS family_care_delete ON public.family_care_documents;
CREATE POLICY family_care_delete ON public.family_care_documents FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));
COMMENT ON TABLE public.family_care_documents IS 'Private child profiles and meal plans per login; intentionally not shared with the household.';
COMMIT;
