BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- SAVINGS-RECONCILIATION-1: balance confirmations and audit adjustments.
-- No wallet, saving_transactions, or transactions writes. Apply separately after review.
ALTER TABLE public.savings ADD COLUMN IF NOT EXISTS balance_revision bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.saving_reconciliations (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  saving_id uuid NOT NULL REFERENCES public.savings(id) ON DELETE CASCADE,
  expected_balance numeric NOT NULL,
  actual_balance numeric NOT NULL CHECK (actual_balance >= 0),
  difference numeric GENERATED ALWAYS AS (actual_balance - expected_balance) STORED,
  expected_revision bigint NOT NULL,
  balance_revision bigint NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reconciled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expected_balance = actual_balance OR NULLIF(trim(note), '') IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS saving_reconciliations_latest_idx
  ON public.saving_reconciliations(user_id, saving_id, reconciled_at DESC, id DESC);
ALTER TABLE public.saving_reconciliations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS saving_reconciliations_select ON public.saving_reconciliations;
CREATE POLICY saving_reconciliations_select ON public.saving_reconciliations
  FOR SELECT TO authenticated
  USING (user_id = public.current_finance_scope_owner_user_id());
REVOKE ALL ON TABLE public.saving_reconciliations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.saving_reconciliations TO authenticated;

CREATE OR REPLACE FUNCTION public.saving_balance_revision_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.balance_revision := 0;
  ELSIF NEW.balance IS DISTINCT FROM OLD.balance THEN
    NEW.balance_revision := OLD.balance_revision + 1;
  ELSE
    NEW.balance_revision := OLD.balance_revision;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.saving_balance_revision_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_saving_balance_revision ON public.savings;
CREATE TRIGGER trg_saving_balance_revision BEFORE INSERT OR UPDATE ON public.savings
  FOR EACH ROW EXECUTE FUNCTION public.saving_balance_revision_guard();

-- A consistent snapshot of current balances and latest receipts, without
-- inferring "never" from a truncated history query. Results can be paginated by saving_id.
CREATE OR REPLACE FUNCTION public.get_saving_reconciliation_coverage(p_owner_user_id uuid)
RETURNS TABLE (
  saving_id uuid, saving_name text, balance numeric, balance_revision bigint,
  receipt_id uuid, receipt_revision bigint, reconciled_at timestamptz,
  actual_balance numeric, difference numeric, note text
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT s.id, s.name, s.balance, s.balance_revision,
    r.id, r.balance_revision, r.reconciled_at, r.actual_balance, r.difference, r.note
  FROM public.savings s
  LEFT JOIN LATERAL (
    SELECT sr.id, sr.balance_revision, sr.reconciled_at, sr.actual_balance, sr.difference, sr.note
    FROM public.saving_reconciliations sr
    WHERE sr.user_id = s.user_id AND sr.saving_id = s.id
    ORDER BY sr.reconciled_at DESC, sr.id DESC LIMIT 1
  ) r ON true
  WHERE s.user_id = p_owner_user_id
    AND s.user_id = public.current_finance_scope_owner_user_id()
  ORDER BY s.id
$$;
REVOKE ALL ON FUNCTION public.get_saving_reconciliation_coverage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_saving_reconciliation_coverage(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reconcile_saving_balance_atomic(
  p_owner_user_id uuid, p_saving_id uuid, p_request_id uuid,
  p_expected_balance numeric, p_expected_revision bigint, p_actual_balance numeric,
  p_note text DEFAULT NULL
)
RETURNS SETOF public.saving_reconciliations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_owner uuid;
  v_saving public.savings%rowtype;
  v_receipt public.saving_reconciliations%rowtype;
  v_note text := NULLIF(trim(COALESCE(p_note, '')), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'MSR01';
  END IF;
  v_owner := public.current_finance_write_owner_user_id();
  IF v_owner IS NULL OR v_owner IS DISTINCT FROM p_owner_user_id THEN
    RAISE EXCEPTION 'Write permission or workspace mismatch' USING ERRCODE = 'MSR06';
  END IF;
  IF p_saving_id IS NULL OR p_request_id IS NULL OR p_expected_revision IS NULL
    OR p_expected_revision < 0 OR p_expected_balance IS NULL OR p_actual_balance IS NULL
    OR p_expected_balance::text IN ('NaN', 'Infinity', '-Infinity')
    OR p_actual_balance::text IN ('NaN', 'Infinity', '-Infinity')
    OR p_actual_balance < 0 OR p_actual_balance > 9007199254740991 THEN
    RAISE EXCEPTION 'Invalid reconciliation input' USING ERRCODE = 'MSR04';
  END IF;
  IF char_length(v_note) > 500 OR (p_expected_balance IS DISTINCT FROM p_actual_balance AND v_note IS NULL) THEN
    RAISE EXCEPTION 'An adjustment requires a reason of at most 500 characters' USING ERRCODE = 'MSR07';
  END IF;

  SELECT * INTO v_saving FROM public.savings
    WHERE id = p_saving_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Saving not found' USING ERRCODE = 'MSR03';
  END IF;
  -- Idempotent retry after a lost response, with no duplicate receipt.
  SELECT * INTO v_receipt FROM public.saving_reconciliations WHERE id = p_request_id;
  IF FOUND THEN
    IF v_receipt.user_id = v_owner AND v_receipt.saving_id = p_saving_id
      AND v_receipt.actor_user_id = v_actor
      AND v_receipt.expected_balance = p_expected_balance
      AND v_receipt.expected_revision = p_expected_revision
      AND v_receipt.actual_balance = p_actual_balance
      AND v_receipt.note IS NOT DISTINCT FROM v_note THEN
      RETURN NEXT v_receipt;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Request ID already used' USING ERRCODE = 'MSR08';
  END IF;
  -- Revision rejects ABA changes (balance changes and returns to its old value).
  IF v_saving.balance IS DISTINCT FROM p_expected_balance
    OR v_saving.balance_revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Saving balance changed; reload' USING ERRCODE = 'MSR02';
  END IF;
  IF p_actual_balance IS DISTINCT FROM p_expected_balance THEN
    UPDATE public.savings SET balance = p_actual_balance, updated_at = now()
      WHERE id = p_saving_id AND user_id = v_owner
      RETURNING * INTO v_saving;
  END IF;
  RETURN QUERY INSERT INTO public.saving_reconciliations(
    id, user_id, saving_id, expected_balance, actual_balance, expected_revision,
    balance_revision, note, actor_user_id
  ) VALUES (
    p_request_id, v_owner, p_saving_id, p_expected_balance, p_actual_balance,
    p_expected_revision, v_saving.balance_revision, v_note, v_actor
  ) RETURNING *;
END;
$$;
REVOKE ALL ON FUNCTION public.reconcile_saving_balance_atomic(uuid,uuid,uuid,numeric,bigint,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reconcile_saving_balance_atomic(uuid,uuid,uuid,numeric,bigint,numeric,text) TO authenticated;

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime' AND NOT puballtables)
    AND NOT EXISTS (SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'saving_reconciliations') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.saving_reconciliations;
  END IF;
END;
$publication$;
COMMENT ON TABLE public.saving_reconciliations IS
  'Savings balance confirmation/adjustment receipts; not cash flows. Deleted with the savings account.';

NOTIFY pgrst, 'reload schema';
COMMIT;
