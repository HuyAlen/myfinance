-- Disposable fixture only. No schema, data, permissions or statistics changes.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '10s';
SELECT schemaname, tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename IN (
  'transactions','wallets','categories','savings','saving_transactions',
  'saving_reconciliations','wallet_reconciliations','budgets','goals','debts',
  'investments','forex_accounts','forex_cash_transactions','net_worth_snapshots'
)
ORDER BY tablename,indexname;

SELECT relname, seq_scan, idx_scan, n_live_tup, n_dead_tup
FROM pg_stat_user_tables
WHERE schemaname = 'public'
ORDER BY relname;

-- Discover whether statement statistics are available; no extension creation.
SELECT e.extname, n.nspname AS extension_schema
FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pg_stat_statements';
ROLLBACK;
-- If the extension exists, inspect only aggregate metrics (not raw SQL text)
-- from its verified schema: calls, mean_exec_time, total_exec_time, rows,
-- shared_blks_read/hit. Review representative SELECT plans using synthetic IDs.
-- Do not reset stats, use EXPLAIN ANALYZE on writes, or run on production data.
