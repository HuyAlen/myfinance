#!/usr/bin/env bash
set -euo pipefail
: "${PGHOST:?PGHOST must point to disposable PostgreSQL}"
: "${PGDATABASE:?PGDATABASE must point to disposable PostgreSQL}"
: "${PGUSER:?PGUSER must point to disposable PostgreSQL}"
psql -v ON_ERROR_STOP=1 -f scripts/recurring-p03-disposable-fixture.sql
psql -v ON_ERROR_STOP=1 -f supabase/recurring-atomic-idempotency-p03.sql
psql -v ON_ERROR_STOP=1 -f scripts/recurring-p03-disposable-assertions.sql
# Race two identical requests through independent authenticated sessions.
request="SELECT public.record_recurring_occurrence_atomic(
 '11111111-1111-4111-8111-111111111111','category','category-1','category-1',
 'expense','monthly','2026-01-31','2026-03-31',100.50,'wallet-1','2026-03-30','rent');"
(psql -v ON_ERROR_STOP=1 -Atc "SET ROLE authenticated; SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111'; $request" > /tmp/myfinance-recurring-p03-a.out) &
a=$!
(psql -v ON_ERROR_STOP=1 -Atc "SET ROLE authenticated; SET request.jwt.claim.sub='11111111-1111-4111-8111-111111111111'; $request" > /tmp/myfinance-recurring-p03-b.out) &
b=$!
wait "$a"; wait "$b"
cat /tmp/myfinance-recurring-p03-a.out /tmp/myfinance-recurring-p03-b.out
psql -v ON_ERROR_STOP=1 -c "DO \$\$ BEGIN
 IF (SELECT count(*) FROM public.transactions WHERE date >= DATE '2026-03-01' AND date < DATE '2026-04-01' AND \"categoryId\"='category-1') <> 1 THEN RAISE EXCEPTION 'concurrent retry created more than one transaction'; END IF;
 IF (SELECT count(*) FROM public.recurring_occurrence_receipts WHERE period_start=DATE '2026-03-01') <> 1 THEN RAISE EXCEPTION 'concurrent retry created more than one receipt'; END IF;
 IF (SELECT balance FROM public.wallets WHERE id='wallet-1') <> 799.50 THEN RAISE EXCEPTION 'concurrent retry applied wallet effect more than once'; END IF;
END \$\$;"
# Rollback must disable the RPC without deleting receipts or reversing finance data.
psql -v ON_ERROR_STOP=1 -f supabase/recurring-atomic-idempotency-p03-rollback.sql
psql -v ON_ERROR_STOP=1 -c "DO \$\$ BEGIN
 IF to_regprocedure('public.record_recurring_occurrence_atomic(uuid,text,text,text,text,text,date,date,numeric,text,date,text)') IS NOT NULL THEN RAISE EXCEPTION 'rollback left RPC executable'; END IF;
 IF to_regclass('public.recurring_occurrence_receipts') IS NULL THEN RAISE EXCEPTION 'rollback deleted receipt tombstones'; END IF;
END \$\$;"
