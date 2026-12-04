# My Finance Performance V2

Baseline: aeb3ec485f74b7177eb0f9e2f4f9b988de96e447.

## Candidate scope
- Realtime: fixed 75 ms table-event batching, deduplicated mounted callbacks, dispose on user/workspace changes.
- Savings reconciliation: one active coverage read plus latest trailing invalidation; stale pagination stops and cannot publish; atomic mutation and revision checks remain unchanged.
- Financial World: retain same-key completed data with explicit syncing indicator while revalidating. Scope/date changes still remount and clear the old view. A failed/timeout refresh still reports error rather than silently showing stale figures.
- Cumulative goal funding: filter expense/saving types on the server using the same existing client predicate. Preserve complete-row and RLS contracts.
- No schema change, production writes, or persistent balance cache.

## Release gate (pending)
1. Full CI including lint/build/unit and existing complete-read, finance math, reconciliation, household and landscape regression suites.
2. Authenticated baseline/candidate network traces using identical fixture data, device, network and workspace: cold dashboard, repeat navigation, savings, Financial World, post-deposit/withdrawal/reconciliation, and scope switch.
3. Compare request count, response bytes, time to first authoritative summary, all-data-ready, and mobile main-thread time (median and p95, at least 10 comparable runs). Check no duplicate/stale/cross-scope results and exact financial parity.
4. Read-only Supabase query statistics and EXPLAIN on disposable fixtures before proposing indexes or aggregation RPCs. Do not remove exact count or truncate audit ledgers.
5. A broader cross-page cache, complete ledger progressive loading and 3D bundle tuning need separate evidence within this PR before calling the whole Performance V2 effort complete.

## Shared transport (application-wide)
All browser consumers of the singleton Supabase client now coalesce identical concurrent PostgREST table GETs (same origin, full URL, all headers including authorization, and standard SDK options). Each receives an independent Response. No completed result is cached; mutations/RPCs never share, and reads carrying independent cancellation signals bypass sharing. Local writes fence requests both before and after the response, and auth/workspace and Realtime changes fence new reads immediately. Server clients are unchanged. Emergency opt-out: NEXT_PUBLIC_FINANCE_READ_COALESCING=false (rebuild required). This is a short-lived in-flight cache, not a cross-navigation settled balance cache. The deterministic transport tests verify network call counts and correctness; they do not establish real mobile latency. The initial CI found two fixture/contract failures; corrected fixtures exercise the real filter and preserve old listener-map coverage.
