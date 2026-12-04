# P11 — Unified Goals & Financial Life Planner V4

Existing /goals route, no new sidebar entry. Original GoalsPage CRUD, goal funding,
Quick Record deep links and focus links remain unchanged. Two new tabs: long-term
plan and simulation. Planning bundles load on demand; direct navigation supports
?tab=plan or ?tab=simulation. Goal focus/create take precedence.

## Projection contract
- Read scoped current balance sheet using canonical finance calculations, six
  complete calendar months of operating income/expenses, full goal funding history.
  Empty months count in the six-month denominator. Missing data fails closed.
- Only spendable wallets form the common cash pool. Explicit unique flexible
  savings without maturity can fund their own goal, never the wallet pool.
  Shared links, ambiguous heuristics, manual progress, legacy category progress,
  emergency funds, locked savings and investments are not additional available
  cash. Recorded goal progress is displayed separately.
- 12–360 monthly steps; monthly compounding of user-entered annual rates;
  inflation increases living expense and target cost. Positive cash receives
  yield, negative balances are deficits rather than inferred loans.
  Same-month goal priority follows selection order; reserve remains protected.
  Shortfalls are disclosed, not silently borrowed. A goal may receive a partial
  hypothetical allocation; no automatic retry after deadline.
- One-off income/expense events use nominal amounts in the event month.
  No automatic amortization, sale of assets, taxes, investment forecasts, or
  future net-worth calculation. Existing debt and asset totals are context.
  User must include debt service in expense and avoid duplicate events/goals.
- Persist named versioned assumptions only; open/recompare using latest live
  snapshot, not a frozen historical balance. Save as a new scenario, delete with
  confirmation. No localStorage balance cache, no financial ledger writes.
- Personal scenarios: owner of scenario is auth.uid, plus current finance scope;
  viewer can save/delete only their own hypothetical scenarios. No shared
  scenario editing. RLS SELECT/INSERT/DELETE only. Migration required before
  persistence; missing migration explicitly errors while simulation can work.

## Release gate
1. Apply frontend/supabase/life-planner-p11.sql to isolated Supabase first.
2. Verify personal/household A/B isolation, viewer scenario-only permissions,
   anonymous denial, invalid JSON/size rejection, insert/delete behavior.
3. Browser desktop/mobile: all three tabs, lazy load, focus/quick action, saved
   scenarios, compare, deleted goal error, refresh and scope switch.
4. Test multi-goal competition, shared/locked reserves, deficits, inflation,
   horizon/event validation, six-month coverage and preserved ledger balances.
5. Full CI + reviewed migration + authenticated acceptance before merge.
   No production migration is executed by this PR.
6. Known scope: assumptions are private planning metadata, excluded from the
   existing financial ledger backup/restore format; dedicated plan export/import
   and household-shared scenario collaboration are not implemented.
