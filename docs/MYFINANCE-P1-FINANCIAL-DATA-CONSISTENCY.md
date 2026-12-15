# MyFinance P1 — Financial Data Consistency

## Implementation scope

- Shared budget period rollup and summary: prorated limits, exact transaction matching and category-level consumption plans, reused by Budget, Dashboard monthly spending pace and Reports.
- Dashboard actual total expense remains distinct from budgeted consumption. Forecast utilization uses budgeted expense, not all expense or future capital allocations.
- Budget drill-down carries the exact configured month set and date range. The destination is a read-only ledger evidence view, using the same transaction selector. Ordinary transaction summaries still exclude external Forex ledger fees; the UI labels that scope explicitly.
- Report income/expense comparisons use the canonical finance-flow snapshot including Forex fees. Report category breakdown includes the fee ledger. Report budget compliance follows the selected period rather than the current calendar month.
- URL-derived filter changes reset unrelated local filters; ordinary ledger CRUD remains unchanged.

## Verification boundaries

P1 application candidate: no SQL migration, database writes or balance repair. Existing wallet, savings, investment and debt accounting semantics remain in place; the shared regression fixture and repository Quality Gate are not live Production reconciliation, RLS acceptance, or end-to-end browser validation.

The evidence view describes the budget month set at navigation time. If a budget plan changes afterward, reopen it from Budget. The current implementation does not imply that a read across independent tables is a database snapshot.
