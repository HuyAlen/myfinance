-- P11: private, assumption-only scenarios. No financial ledger writes.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE IF NOT EXISTS public.life_plan_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  finance_owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  assumptions jsonb NOT NULL CHECK (
    jsonb_typeof(assumptions) = 'object'
    AND assumptions ? 'version' AND assumptions->'version' = '1'::jsonb
    AND octet_length(assumptions::text) <= 32768
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS life_plan_scenarios_actor_scope_idx
  ON public.life_plan_scenarios(actor_user_id, finance_owner_user_id, id);
ALTER TABLE public.life_plan_scenarios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.life_plan_scenarios FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.life_plan_scenarios TO authenticated;
DROP POLICY IF EXISTS life_plan_scenarios_select ON public.life_plan_scenarios;
CREATE POLICY life_plan_scenarios_select ON public.life_plan_scenarios FOR SELECT TO authenticated
  USING (actor_user_id = auth.uid() AND finance_owner_user_id = public.current_finance_scope_owner_user_id());
DROP POLICY IF EXISTS life_plan_scenarios_insert ON public.life_plan_scenarios;
CREATE POLICY life_plan_scenarios_insert ON public.life_plan_scenarios FOR INSERT TO authenticated
  WITH CHECK (actor_user_id = auth.uid() AND finance_owner_user_id = public.current_finance_scope_owner_user_id());
DROP POLICY IF EXISTS life_plan_scenarios_delete ON public.life_plan_scenarios;
CREATE POLICY life_plan_scenarios_delete ON public.life_plan_scenarios FOR DELETE TO authenticated
  USING (actor_user_id = auth.uid() AND finance_owner_user_id = public.current_finance_scope_owner_user_id());
COMMENT ON TABLE public.life_plan_scenarios IS
  'Personal hypothetical assumptions scoped to the current finance owner; never an authoritative balance or ledger.';
COMMIT;
