# MyFinance P2 — Performance Optimization V3

## Candidate changes
- Header: the idle notification snapshot needs seven collections (including wallets for recurring schedule validity), not nine. Portfolio and Forex account lookups run only while the search dropdown is active. Search-only realtime changes invalidate only the search index. The existing notification rules and complete historical transaction input are preserved.
- Header avoids an eager initial threshold refresh competing with the idle load, guards stale workspace completion, memoizes search only while open, and stops transaction matching at the existing two-result display limit.
- Budgets: read the union of the exact selected date range and all three calendar months used by Smart Budget. Keep all budget rows for CRUD and cloning. Scope/period-keyed view and request generation fence reject old responses; initial figures are withheld until a successful read. The existing P1 rollup and Smart Budget calculations are reused.
- Settings: nine exact PostgREST HEAD counts, owner-scoped, with the same legacy-category exclusions as visible collection readers (including null-category behavior). Missing counts, failed queries and scope changes fail closed. No row body or pagination is required for counts.
- Existing shared in-flight read transport remains the reuse layer. No persistent financial cache, speculative prefetch of balances, new SQL migration, or change to write/ledger semantics.
- Dashboard already uses its bounded transaction range and narrow cumulative goal-funding reader; those paths are retained rather than rewriting an established staged loader.

## Verification boundaries
- Regression fixtures compare bounded and full-history Budget calculations, actual SDK request shape for counts, demand-loaded Header domains and early-exit search.
- Full CI is the application candidate release gate. Fixture counts and request topology are not a measured production latency improvement. Production/browser benchmark (cold/warm navigation, large histories, iPhone Safari, workspace switching, slow/offline network and realtime mutation) remains required for full performance acceptance.
- PostgREST counts are independent reads, not a database snapshot. No production ACL/RLS, balance reconciliation, or data repair is included.
