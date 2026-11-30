-- MYFINANCE-P0.3 BEGIN RECURRING ATOMIC IDEMPOTENCY
-- Reviewed additive package; never run against Production without explicit approval.
BEGIN;

-- A receipt is an immutable execution tombstone, not another finance ledger.
-- Deliberately no FK to transactions/categories: deletion of a realized row
-- must not recreate an occurrence after an old timed-out request.
CREATE TABLE IF NOT EXISTS public.recurring_occurrence_receipts (
  idempotency_key text PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id text NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('income','expense')),
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end > period_start),
  transaction_id text NOT NULL UNIQUE,
  request_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recurring_occurrence_period_unique UNIQUE
    (owner_user_id, category_id, transaction_type, period_start, period_end)
);
CREATE INDEX IF NOT EXISTS recurring_occurrence_receipts_scope_idx
  ON public.recurring_occurrence_receipts
  (owner_user_id, category_id, transaction_type, period_start, period_end);
ALTER TABLE public.recurring_occurrence_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.recurring_occurrence_receipts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_recurring_occurrence_atomic(
  p_expected_owner_user_id uuid,
  p_source text,
  p_source_id text,
  p_category_id text,
  p_expected_type text,
  p_expected_recurrence text,
  p_expected_anchor date,
  p_due_date date,
  p_amount numeric,
  p_wallet_id text,
  p_actual_date date,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET DateStyle = 'ISO, YMD'
AS $$
DECLARE
  v_owner uuid;
  v_category public.categories%ROWTYPE;
  v_source public.transactions%ROWTYPE;
  v_receipt public.recurring_occurrence_receipts%ROWTYPE;
  v_created public.transactions%ROWTYPE;
  v_start date;
  v_end date;
  v_month_start date;
  v_month_end date;
  v_expected_due date;
  v_key text;
  v_fingerprint text;
  v_tx_id text;
  v_category_valid boolean;
  v_category_mirror boolean;
  v_legacy_count integer;
  v_existing_count bigint;
  v_existing_id text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'MFR01';
  END IF;
  v_owner := public.current_finance_write_owner_user_id();
  IF v_owner IS NULL OR v_owner IS DISTINCT FROM p_expected_owner_user_id
     OR v_owner IS DISTINCT FROM public.current_finance_scope_owner_user_id() THEN
    RAISE EXCEPTION 'Finance write scope changed or denied' USING ERRCODE = 'MFR01';
  END IF;

  IF p_source IS NULL OR p_source NOT IN ('category','transaction')
     OR p_source_id IS NULL OR btrim(p_source_id) = '' OR length(p_source_id) > 512
     OR p_category_id IS NULL OR btrim(p_category_id) = '' OR length(p_category_id) > 512
     OR p_expected_type IS NULL OR p_expected_type NOT IN ('income','expense')
     OR p_expected_recurrence IS NULL OR p_expected_recurrence NOT IN ('daily','weekly','monthly','yearly')
     OR p_expected_anchor IS NULL OR p_due_date IS NULL OR p_actual_date IS NULL
     OR NOT isfinite(p_expected_anchor) OR NOT isfinite(p_due_date) OR NOT isfinite(p_actual_date)
     OR p_expected_anchor < DATE '1900-01-01' OR p_due_date > DATE '9998-12-31'
     OR p_due_date < p_expected_anchor
     OR p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity')
     OR p_amount <= 0 OR p_amount > 9999999999999.99 OR round(p_amount, 2) <> p_amount
     OR p_wallet_id IS NULL OR btrim(p_wallet_id) = '' OR length(p_wallet_id) > 512
     OR p_note IS NULL OR length(p_note) > 4000 THEN
    RAISE EXCEPTION 'Invalid recurring occurrence request' USING ERRCODE = 'MFR02';
  END IF;

  -- Match the canonical UI calendar semantics, including clamped month-end
  -- and leap-year anchors. Identity is the reconciliation window, not the
  -- editable actual date, amount, note, wallet or random client request ID.
  v_month_start := date_trunc('month', p_due_date::timestamp)::date;
  v_month_end := (v_month_start + interval '1 month')::date;
  IF p_expected_recurrence = 'daily' THEN
    v_start := p_due_date; v_end := p_due_date + 1;
  ELSIF p_expected_recurrence = 'weekly' THEN
    IF (p_due_date - p_expected_anchor) % 7 <> 0 THEN
      RAISE EXCEPTION 'Invalid weekly occurrence' USING ERRCODE = 'MFR02';
    END IF;
    v_start := p_due_date; v_end := p_due_date + 7;
  ELSE
    v_expected_due := least(v_month_start + (extract(day FROM p_expected_anchor)::integer - 1), v_month_end - 1);
    IF p_due_date <> v_expected_due OR
       (p_expected_recurrence = 'yearly' AND extract(month FROM p_due_date) <> extract(month FROM p_expected_anchor)) THEN
      RAISE EXCEPTION 'Invalid calendar occurrence' USING ERRCODE = 'MFR02';
    END IF;
    v_start := v_month_start; v_end := v_month_end;
  END IF;
  IF p_actual_date < v_start OR p_actual_date >= v_end THEN
    RAISE EXCEPTION 'Actual date is outside occurrence' USING ERRCODE = 'MFR02';
  END IF;

  v_key := encode(digest(convert_to(jsonb_build_array(
    'myfinance-recurring-v1', v_owner, p_category_id, p_expected_type, v_start, v_end
  )::text, 'UTF8'), 'sha256'), 'hex');
  v_tx_id := 'recurring-v1:' || v_key;
  v_fingerprint := encode(digest(convert_to(jsonb_build_array(
    p_source, p_source_id, p_expected_recurrence, p_expected_anchor, p_due_date,
    p_amount::text, p_wallet_id, p_actual_date, p_note
  )::text, 'UTF8'), 'sha256'), 'hex');

  -- All recurring writers in this RPC serialize at category/type scope,
  -- including aliases and changed frequency/anchor windows. Hash collisions
  -- only serialize unrelated categories; they cannot merge their receipts.
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(
    'myfinance-recurring-v1', v_owner, p_category_id, p_expected_type
  )::text, 0));

  -- Recheck permission after the potentially blocking lock.
  IF public.current_finance_write_owner_user_id() IS DISTINCT FROM v_owner
     OR public.current_finance_scope_owner_user_id() IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'Finance scope changed' USING ERRCODE = 'MFR01';
  END IF;

  SELECT * INTO v_receipt FROM public.recurring_occurrence_receipts
    WHERE owner_user_id = v_owner AND category_id = p_category_id
      AND transaction_type = p_expected_type
      AND period_start < v_end AND period_end > v_start
    ORDER BY period_start, idempotency_key LIMIT 1;
  IF FOUND THEN
    IF v_receipt.idempotency_key <> v_key OR v_receipt.request_fingerprint <> v_fingerprint THEN
      RETURN jsonb_build_object('status','conflict','transactionId',v_receipt.transaction_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.transactions
      WHERE id = v_receipt.transaction_id AND user_id = v_owner) THEN
      RETURN jsonb_build_object('status','removed','transactionId',v_receipt.transaction_id);
    END IF;
    RETURN jsonb_build_object('status','replayed','transactionId',v_receipt.transaction_id);
  END IF;

  -- Authoritative source validation: caller cannot choose arbitrary category,
  -- recurrence, anchor, type or an out-of-scope source. Category edits are
  -- serialized by its row lock. This is additive and does not rewrite anchors.
  SELECT * INTO v_category FROM public.categories
    WHERE id = p_category_id AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND OR v_category.type::text <> p_expected_type THEN
    RAISE EXCEPTION 'Recurring category not found or changed' USING ERRCODE = 'MFR03';
  END IF;

  v_category_valid := COALESCE(v_category.default_amount > 0, false)
    AND COALESCE(v_category.recurrence IN ('daily','weekly','monthly','yearly'), false)
    AND v_category.next_run_date IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.wallets
      WHERE id = v_category.default_wallet_id AND user_id = v_owner);

  IF p_source = 'category' THEN
    IF p_source_id <> p_category_id OR NOT v_category.is_recurring OR NOT v_category_valid
       OR v_category.recurrence IS DISTINCT FROM p_expected_recurrence
       OR v_category.next_run_date IS DISTINCT FROM p_expected_anchor THEN
      RAISE EXCEPTION 'Recurring schedule changed or is disabled' USING ERRCODE = 'MFR03';
    END IF;
  ELSE
    SELECT * INTO v_source FROM public.transactions
      WHERE id = p_source_id AND user_id = v_owner FOR UPDATE;
    IF NOT FOUND OR NOT v_source."isRecurring"
       OR v_source.type::text <> p_expected_type OR v_source."categoryId" <> p_category_id
       OR v_source.recurrence::text IS DISTINCT FROM p_expected_recurrence
       OR v_source."nextRunDate" IS DISTINCT FROM p_expected_anchor
       OR NOT EXISTS (SELECT 1 FROM public.wallets WHERE id = v_source."walletId" AND user_id = v_owner) THEN
      RAISE EXCEPTION 'Legacy recurring schedule changed or is disabled' USING ERRCODE = 'MFR03';
    END IF;
    v_category_mirror := v_category_valid
      AND round(v_category.default_amount) = round(v_source.amount)
      AND v_category.default_wallet_id = v_source."walletId"
      AND v_category.recurrence = v_source.recurrence::text
      AND v_category.next_run_date = v_source."nextRunDate";
    -- A valid category is authoritative even when paused if it mirrors the legacy source.
    IF v_category_mirror OR (v_category_valid AND v_category.is_recurring) THEN
      RAISE EXCEPTION 'Legacy schedule is shadowed or ambiguous' USING ERRCODE = 'MFR04';
    END IF;
  END IF;

  SELECT count(*) INTO v_legacy_count FROM public.transactions t
    WHERE t.user_id = v_owner AND t."categoryId" = p_category_id
      AND t.type::text = p_expected_type AND t."isRecurring"
      AND t.amount > 0 AND t.recurrence IS NOT NULL AND t."nextRunDate" IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = t."walletId" AND w.user_id = v_owner)
      AND NOT (v_category_valid
        AND round(v_category.default_amount) = round(t.amount)
        AND v_category.default_wallet_id = t."walletId"
        AND v_category.recurrence = t.recurrence::text
        AND v_category.next_run_date = t."nextRunDate");
  IF (p_source = 'category' AND v_legacy_count > 0)
     OR (p_source = 'transaction' AND v_legacy_count <> 1) THEN
    RAISE EXCEPTION 'Ambiguous recurring schedules' USING ERRCODE = 'MFR04';
  END IF;

  -- Historical/manual transactions have no reliable schedule ID. Preserve
  -- existing category/type/window reconciliation; never infer a receipt or
  -- write another transaction when any historical match already exists.
  SELECT count(*), min(id) INTO v_existing_count, v_existing_id
    FROM public.transactions WHERE user_id = v_owner AND type::text = p_expected_type
      AND "categoryId" = p_category_id AND amount > 0 AND date >= v_start AND date < v_end;
  IF v_existing_count > 0 THEN
    RETURN jsonb_build_object('status','already_recorded','transactionId',
      CASE WHEN v_existing_count = 1 THEN v_existing_id ELSE NULL END);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.wallets WHERE id = p_wallet_id AND user_id = v_owner) THEN
    RAISE EXCEPTION 'Wallet not found in finance scope' USING ERRCODE = 'MFR03';
  END IF;

  -- Reserve the identity and apply the existing authoritative Finance Engine
  -- in ONE transaction. The nested RPC computes/validates the wallet effect
  -- and emits existing audit triggers. Any exception rolls back the receipt.
  INSERT INTO public.recurring_occurrence_receipts
    (idempotency_key, owner_user_id, category_id, transaction_type, period_start,
     period_end, transaction_id, request_fingerprint)
    VALUES (v_key, v_owner, p_category_id, p_expected_type, v_start, v_end, v_tx_id, v_fingerprint);

  SELECT * INTO v_created FROM public.create_finance_transaction(
    p_id => v_tx_id, p_type => p_expected_type, p_amount => p_amount,
    p_category_id => p_category_id, p_wallet_id => p_wallet_id, p_note => p_note,
    p_date => p_actual_date, p_effect_wallet_id_1 => p_wallet_id,
    p_effect_delta_1 => CASE WHEN p_expected_type = 'income' THEN p_amount ELSE -p_amount END,
    p_is_recurring => false
  );
  IF v_created.id IS DISTINCT FROM v_tx_id OR v_created.user_id IS DISTINCT FROM v_owner THEN
    RAISE EXCEPTION 'Finance Engine scope mismatch' USING ERRCODE = 'MFR01';
  END IF;

  RETURN jsonb_build_object('status','created','transactionId',v_tx_id);
END;
$$;
REVOKE ALL ON FUNCTION public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text)
  TO authenticated;
COMMIT;
-- MYFINANCE-P0.3 END RECURRING ATOMIC IDEMPOTENCY
