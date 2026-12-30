-- P0: personal annual workbooks, isolated from shared household/finance ledgers.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE IF NOT EXISTS public.annual_plans (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  document jsonb NOT NULL CHECK (
    jsonb_typeof(document) = 'object' AND document ? 'version'
    AND document->'version' = '1'::jsonb
    AND document ? 'sheets' AND jsonb_typeof(document->'sheets') = 'array'
    AND document ? 'tasks' AND jsonb_typeof(document->'tasks') = 'array'
    AND octet_length(document::text) <= 600000
  ),
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (user_id, year)
);
ALTER TABLE public.annual_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.annual_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.annual_plans TO authenticated;
GRANT UPDATE (document, revision) ON TABLE public.annual_plans TO authenticated;
DROP POLICY IF EXISTS annual_plans_select ON public.annual_plans;
CREATE POLICY annual_plans_select ON public.annual_plans FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS annual_plans_insert ON public.annual_plans;
CREATE POLICY annual_plans_insert ON public.annual_plans FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND revision = 1);
DROP POLICY IF EXISTS annual_plans_update ON public.annual_plans;
CREATE POLICY annual_plans_update ON public.annual_plans FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
COMMENT ON TABLE public.annual_plans IS 'Private per-login planner; intentionally independent of household finance scope and ledgers.';
COMMIT;
