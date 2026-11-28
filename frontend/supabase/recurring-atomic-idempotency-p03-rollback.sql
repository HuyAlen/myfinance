-- MYFINANCE-P0.3 non-destructive emergency rollback; REVIEW ONLY.
-- Retain immutable receipts and all ledger/audit/balance data.
-- Disabling the RPC is fail-closed: new UI must not fall back to random IDs.
BEGIN;
REVOKE ALL ON FUNCTION public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text)
  FROM PUBLIC, anon, authenticated, service_role;
DROP FUNCTION public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text);
COMMIT;
-- To re-enable, reapply the reviewed additive forward package. No table removal,
-- DELETE, balance reversal, or automated re-enable of the legacy UI path.
