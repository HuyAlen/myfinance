# P7 — Architecture & Performance V4 (first integrated candidate)

Base: P6 main `790b8f47ca26a58fd87a1bc5d41cd71023a6dccf`.

## Implemented
- Shared one-pass requested-month index for Dashboard monthly cash flow and Reports monthly tables, followed by the existing canonical flow engine. Preserve all fees, capital classifications, date ranges, empty months, row ordering and export semantics. Extract Reports row model. Reuse the VND formatter and build Reports category lookup once.
- Transactions normalizes the keyword once and runs cheap date/type/wallet/category/amount filters before constructing search text. Empty keywords perform no per-row text/currency formatting. No list truncation, changed mutation flow or settled financial cache.
- Reports and Savings use shared owner-scoped exact-count paginated savings account/movement readers. Stable final ordering key, fail on missing count, reject changed scope. Scope-keyed page subtrees and Savings generation guard reduce stale publication. Keep full history for goal funding, financial analytics and reconciliation; don't substitute a period-limited ledger. RLS remains authoritative. No claim of atomic DB snapshot.
- Legacy service worker restricts cache to immutable app asset paths, bounds it to 96 entries, skips sensitive/private responses and preserves unrelated caches. Navigation is network-first. Existing registration is intentionally disabled and is not enabled by this change.
- Regression includes large one-pass operation-count fixture, canonical flow parity, lazy search, actual SDK paging with lower server cap and scope change, and VM worker lifecycle checks.

## Verification and remaining scope
Full Quality Gate must pass. No authenticated browser/real-device or paired p95 measurement is claimed. Use the P6 active-route gate with identical synthetic fixture data and production builds, baseline P5 and exact candidate SHA, plus actual iPhone/Android. The 2s cold / 300ms warm p95 and finance parity gates remain; do not relax evidence policy. The existing P6 release inventory remains HOLD until external receipts are verified.

This is an incremental refactor, not a rewrite of all large page components or a complete performance acceptance. Deeper Dashboard/Transactions UI extraction, Reports/Settings domain-specific progressive loading, measured bundle/image optimization, and further Realtime tuning depend on paired measurements and separate review. No migration, production mutation, deployment configuration change or new dependency.
