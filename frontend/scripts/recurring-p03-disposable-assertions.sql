\set ON_ERROR_STOP on
SET ROLE authenticated;
SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
-- Month-end clamp: Jan 31 -> Feb 28.
SELECT public.record_recurring_occurrence_atomic(
 '11111111-1111-4111-8111-111111111111','category','category-1','category-1',
 'expense','monthly','2026-01-31','2026-02-28',100,'wallet-1','2026-02-27','rent'
);
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT balance FROM public.wallets WHERE id='wallet-1') <> 900 THEN RAISE EXCEPTION 'wallet not atomically debited'; END IF;
 IF (SELECT count(*) FROM public.transactions WHERE "categoryId"='category-1') <> 1 THEN RAISE EXCEPTION 'expected one ledger row'; END IF;
 IF (SELECT count(*) FROM public.finance_audit_log) <> 1 THEN RAISE EXCEPTION 'expected one atomic audit row'; END IF;
END $test$;
-- Same identity and payload is replay-safe.
DO $test$ DECLARE v jsonb; BEGIN
 v:=public.record_recurring_occurrence_atomic(
 '11111111-1111-4111-8111-111111111111','category','category-1','category-1',
 'expense','monthly','2026-01-31','2026-02-28',100,'wallet-1','2026-02-27','rent');
 IF v->>'status'<>'replayed' THEN RAISE EXCEPTION 'expected replayed, got %',v; END IF;
END $test$;
-- Same occurrence, edited payload is a conflict; no second wallet effect.
DO $test$ DECLARE v jsonb; BEGIN
 v:=public.record_recurring_occurrence_atomic(
 '11111111-1111-4111-8111-111111111111','category','category-1','category-1',
 'expense','monthly','2026-01-31','2026-02-28',120,'wallet-1','2026-02-27','rent changed');
 IF v->>'status'<>'conflict' THEN RAISE EXCEPTION 'expected conflict, got %',v; END IF;
END $test$;
-- Wrong actor/owner is rejected.
DO $test$ BEGIN
 PERFORM public.record_recurring_occurrence_atomic(
 '22222222-2222-4222-8222-222222222222','category','category-1','category-1',
 'expense','monthly','2026-01-31','2026-03-31',100,'wallet-1','2026-03-30','rent');
 RAISE EXCEPTION 'expected owner denial';
EXCEPTION WHEN SQLSTATE 'MFR01' THEN NULL; END $test$;
-- Deleting a realized row leaves its receipt tombstone; retry cannot recreate it.
DELETE FROM public.transactions WHERE id LIKE 'recurring-v1:%';
DO $test$ DECLARE v jsonb; BEGIN
 v:=public.record_recurring_occurrence_atomic(
 '11111111-1111-4111-8111-111111111111','category','category-1','category-1',
 'expense','monthly','2026-01-31','2026-02-28',100,'wallet-1','2026-02-27','rent');
 IF v->>'status'<>'removed' THEN RAISE EXCEPTION 'expected removed tombstone, got %',v; END IF;
 IF (SELECT balance FROM public.wallets WHERE id='wallet-1') <> 900 THEN RAISE EXCEPTION 'deleted row must not be recreated'; END IF;
END $test$;
RESET ROLE;
