# Performance Acceptance & Final Release Gate — P6 active routes

This is an operator-run gate, not a release approval. The P6 matched baseline is
P5 main `cdcfbedb15205fa787902daae9bcc931f54ec03d`. Test the exact current candidate.
The historical PR #66 V2 baseline `aeb3ec485f74b7177eb0f9e2f4f9b988de96e447`
and retired 3D scene results are separate and must not be mixed with P6 evidence.
The latency and duplicate-reduction thresholds are unchanged; if no reduction can be demonstrated, the gate stays HOLD.
The initial application candidate `5f6f7e3238ccccfe4baf33ae28c9fa54f0374526`
passed 3,370 unit/contract tests and production build. SDK fixtures cut 12
identical concurrent collection requests to 4. Those results are not a live
browser or database benchmark.

## 1. Environment

Use two **production builds** (`npm ci`, `npm run build`, `npm start`)
in separate clean git worktrees, e.g. 127.0.0.1:3100 and 127.0.0.1:3101.
Set the public Supabase URL and anon key to the same **disposable local**
Supabase instance (e.g. 127.0.0.1:54321) before building. Never copy the
production env file. Seed synthetic accounts and ledgers, complete onboarding,
and freeze fixture data/date/period/preferences during the paired runs.
Use independently calculated expected displayed amounts/record counts.
Confirm the two running servers were started from their matching builds;
the runner checks checked-out SHA, not the identity of an arbitrary HTTP server.

Install Playwright in a separate local tool directory with a reviewed pinned
version, then install Chromium. No dependency or lockfile changes are required
in MyFinance. Node 24 is required for the standalone runner's TS type stripping.
Do not commit credentials, browser storage state, the private config or results.

## 2. Browser gate

Copy `scripts/performance/browser-acceptance.config.example.json` outside
the repository and fill the two worktree paths, exact current candidate SHA,
Playwright package.json path and output path. Replace every placeholder with
a verified unique selector and exact visible fixture value. Each case must
assert first authoritative data and completed data (not merely a page title).
Configure real warm-navigation clicks (including mobile menu, quick record
form and Forex tab); do not substitute page.goto for warm navigation. All
17 active scenarios are mandatory; the retired 3D route is covered by HTTP redirect smoke instead. The script rejects missing scenarios and wrong
source SHAs and will only access explicit loopback origins in the browser.
Ensure both builds are configured for local Supabase also on the server.

Run from candidate root:

```powershell
node scripts/performance/browser-acceptance.mjs "C:\Path\To\private-config.json"
```

Log in through the two headed browser windows using disposable test accounts
in the same workspace. The session state remains in memory. No financial values
or authentication state are written by the runner. Each sample uses a fresh
browser context; the mobile profile is Chromium emulation (390x844, 4x CPU,
100 ms latency, 1.5 Mbps down, 750 kbps up), not real iOS Safari.
Paired baseline/candidate measurements alternate order, with 10 runs per
profile/mode/case. The evidence output includes first/all ready timings,
HTTP read count, overlapping identical GETs, response bytes and long-task time.
The comparison uses p95 budgets (cold dashboard <=2000 ms, warm <=300 ms),
no p95 regression and >=50% reduction in observed overlapping duplicates.
A fixture with no baseline overlapping duplicates cannot prove the latter.
Quiet wait is excluded from ready timings. No timing thresholds are silently
relaxed. If browser setup or a selector fails, the command exits nonzero.
Review exact fixture assertions and compare results on a real phone too.

## 3. Financial and database gate (separate evidence, not implied by browser pass)

On a separate disposable fixture, run baseline and candidate write/read-after-write
checks: income/expense/transfer, wallet reconciliation, savings deposit/withdraw/
reconciliation/internal transfer, investment/Forex, household A -> B -> A,
sign-out/login, realtime from a second session, and permission rejection.
Compare balances, full row counts, receipts, historical totals and RLS across
both versions. Do not change production data. Restore fixture between variants.
Capture a sanitized receipt with exact SHA, fixture ID, each expected vs actual
result, and PASS/FAIL. No private account information in the receipt.

Use `scripts/performance/database-readonly.sql` against disposable Postgres
to inventory indexes and query statistics. Review plans on actual representative
fixture queries via EXPLAIN (ANALYZE, BUFFERS) only for SELECT statements.
Record plans, p95 observations, candidate differences and rationale; do not
drop exact counts or deploy speculative indexes. Statistics extension may be
absent: record that explicitly and use isolated EXPLAIN evidence.

## 4. Final decision

- Full GitHub Quality Gate on exact current PR SHA (TypeScript, ESLint, all tests, build).
- BROWSER_PASS for the exact SHA and complete reviewed fixture assertions; real-device smoke.
- Independent financial mutation/scope integrity PASS and database evidence PASS.
- Remaining application scope (cross-navigation cache, progressive ledger loading,
  SQL tuning where proven necessary) reviewed; no claim of complete V2 if unfinished.
- PR mergeable and reviewed, no bypass. A browser PASS is never an automatic merge.
  Missing evidence or failed thresholds => HOLD. No production action by these scripts.
