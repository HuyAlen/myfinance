# P5 — Full Regression & Release

Base: P4 main commit `7823395ab286f85164db6bbab634e9dc62edd5a9`.

## Automated candidate scope
- Align AI Chat context and financial-summary tool with the canonical fee-inclusive finance flow and Vietnam-local month-to-date cutoff.
- Cross-surface fixture using the real Supabase SDK with an intercepted network, explicit owner predicate, independent expected balances and missing-ledger failure. This is not live RLS or mutation execution.
- Existing locked install, TypeScript, ESLint, Vitest and Next production build remain required. Add compiled production HTTP startup smoke with CI-only placeholder settings, 18 HTML routes, retired Financial World redirect, manifest/service worker, and seven unauthenticated API rejection checks. No browser interaction or database access is claimed.
- Fail-closed evidence inventory: exact SHA, every required check, PASS, reviewed evidence ID, no duplicates. A validated inventory does not independently authenticate receipts.

## Operator acceptance (not executed by GitHub CI)
Run from the clean candidate checkout with Node 24:

```powershell
node scripts/release/check-readiness.mjs "C:\\private\\reviewed-evidence.json"
```

For each check in `frontend/src/lib/release/releaseReadiness.ts`, provide a row with domain, check, candidateSha, status (PASS/FAIL/NOT_RUN), reviewed boolean, and sanitized evidenceId. Top-level fields are candidateSha and evidence. Do not commit real account IDs, credentials, raw ledger data or browser storage. Use independently checked receipts and record expected vs actual values privately. Missing evidence produces HOLD. Only declare release accepted after checking actual receipts, not merely the JSON.

### Financial & security
Use a disposable database with two owners, member and viewer. Record independent opening/closing balance and row counts for income, expense, transfer, reconciliation, Savings, Portfolio/Forex, goal/budget, recurring retry, backup/restore. Verify owner/member/viewer and cross-owner access, A→B→A switches, expired auth, AI consent revocation and explicit write confirmation. Review production ACL via existing read-only audit scripts only with operator approval. Never run apply/restore/reset on Production for testing.

### Performance & device
Reuse the paired browser gate in docs/PERFORMANCE-ACCEPTANCE.md and the read-only SQL plan audit. Validate all active routes, including AI Insights and Recurring, using actual browser data readiness and independent fixture values. The historical performance runner still includes the retired Financial World route: do not claim its old scene benchmark has run or repurpose it silently. Review a matched active-route baseline/config before declaring the final performance gate. Verify desktop, actual iPhone Safari, Android, dark mode, keyboard/dialog focus, PWA reload. Emulation is not a real-device pass.

### Deployment
Verify main/production deployed SHA, authorized read-only production smoke and known-good rollback target. CI does not deploy directly; existing Git integration may do so. No database migrations or production mutations authorized by this PR. The release remains HOLD when any mandatory external evidence is missing.
