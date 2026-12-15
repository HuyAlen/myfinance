# P6 — Release and Security Hardening

Baseline: P5 main `cdcfbedb15205fa787902daae9bcc931f54ec03d`. This is a code candidate, not a production acceptance receipt.

## Code scope
- Bound anonymous performance beacons to 4 KiB actual streamed bytes and a 3-second body read; exact same-origin JSON, finite metrics, closed route/name/rating values, no arbitrary context/IDs/client timestamps in logs. Client stops transmitting unused context, device and session IDs. 240 admissions/minute per process, not a distributed WAF. Requests return empty no-store 204 on accept or drop. Validate reverse proxy origin behavior and a distributed rate limit before wider release. No authentication data or real finance values in telemetry.
- Active-route performance suite uses P5 main as a deliberately new matched baseline, with 17 cases including Recurring, AI Insights, Settings, Categories, Activity and Help. Retired Financial World stays covered by redirect smoke. Keep original p95 and duplicate-reduction requirements. No new benchmark results claimed.
- Actual SDK recurring retry/concurrency fixture checks unchanged occurrence IDs and modeled single effects. Existing atomic database RPC, consent, financial writes and schema are unchanged. The fixture is not proof of live atomicity or RLS.
- P5 32 checks retained; two independent security checks added: required main CI and distributed telemetry edge limit. 34 total. CI-only metadata cannot mark external evidence PASS.

## Operator acceptance (all still NOT_RUN until verified)
1. Repository administrator: enable a main-targeted active ruleset requiring pull requests and the Quality Gate check, no force pushes/deletion, no unreviewed bypass. Verify with the exact repo settings/API and record evidence. Connector cannot change administration settings. Do not confuse a passing run with enforced protection.
2. Use existing production-data-audit-1-preflight.sql, then production-data-audit-1-integrity.sql only after all prerequisites PASS; verify prod-acl-drift-1-phase2-verify.sql separately and default privileges. Read-only, aggregate receipts, approved target only. Do not execute apply/restore/reset scripts in Production. Remediation needs separate reviewed migration approval.
3. Disposable database: seed two owners, a member and a viewer with independent expected ledger balances. Test income/expense/transfer, wallet reconciliation, savings/portfolio/Forex, budget/goal parity, backup/restore. Test two authenticated members confirming the same recurring occurrence simultaneously, lost reply retry, stale schedule and scope switch, viewer denial; verify one row and one wallet effect using independent reads. Do not infer success from SDK fixture.
4. Reuse AI privacy route integration suite, then actual authenticated A→B→A workspace switching, expired auth, consent revoked mid-run and explicit confirmation. No provider egress without valid consent. No production financial mutation for test.
5. Run updated performance browser gate on isolated local builds with independent exact fixture values. Review actual iPhone Safari, Android, desktop, dark mode, keyboard/modal focus and PWA reload. Emulation is not real-device acceptance. Do not invent performance receipts.
6. Verify distributed edge rate limiting and same-origin telemetry on intended deployment. Check sanitized aggregate counters without sensitive payloads. Per-process cap alone is not a distributed guarantee.
7. Confirm deployed exact main SHA, approved read-only smoke, reviewed rollback target. Git merge may trigger existing integration; no deployment/migration by this code.

From clean exact checkout with Node 24:
```powershell
node scripts/release/create-evidence-template.mjs > "$env:TEMP\myfinance-p6-evidence.json"
node scripts/release/check-readiness.mjs "$env:TEMP\myfinance-p6-evidence.json"
```
First command produces only NOT_RUN rows. Review private receipts and set PASS only for actually verified evidence on the exact SHA. Missing/failed/stale/unreviewed evidence is HOLD. EVIDENCE_COMPLETE validates inventory, not receipt authenticity. Code merge after full CI is distinct from external release acceptance.
