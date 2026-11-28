# MYFINANCE-P0.3 — Recurring Atomic Idempotency

Baseline: 546debf45827e686d995b915792126f394fe3979.

## Audit
The existing Recurring Money UI checks a freshly read ledger and then calls addTransaction with a new random UUID. Both requests can pass the check before either commits. create_finance_transaction already applies the transaction and wallet effect atomically, validates the effect, and is scoped to the active write owner after the household overlay. It cannot deduplicate unrelated random IDs. Existing recurrence is category-backed or legacy transaction-backed; the historical matching rule is category/type + calendar occurrence window, with exact legacy mirrors shadowed by the category.

## Candidate contract
- Server derives the SHA-256 identity from owner, category, income/expense and normalized period. The actual date, amount, note and wallet are editable, not identity. Daily is one day, weekly is seven days starting at the valid anchor occurrence, monthly/yearly use that occurrence's calendar month. Monthly/yearly clamp short months/leap days.
- One category/type advisory transaction lock serializes all new recurring RPC calls, including aliases and overlapping changed windows. Unique receipt + deterministic transaction ID is the second boundary. Receipts and canonical transaction/wallet/audit changes commit or roll back together.
- Exact same request returns replayed; changed payload or overlapping receipt returns conflict, deleted realized transaction returns removed. A receipt survives transaction/category deletion, so lost-response retry never recreates a deleted payment. A legacy/manual matching transaction returns already_recorded without guessing attribution or backfilling.
- Server checks authentication, active household write owner (including expected owner from the UI), current source, category, recurrence, anchor, wallet ownership and ambiguity; all deltas derived server-side. Receipt table has RLS and no direct application-role grants. Only authenticated callers can execute the function. All finance mutations use the existing canonical RPC and audit triggers.
- No schedule anchor mutation, no auto-create, no random-ID fallback when RPC unavailable. Existing generic transaction APIs remain unchanged.
- Rollback disables/drops ONLY the new RPC; retain receipts, transactions, balances and audit records. Do not restore the unsafe client path. Reapply additive migration to resume.

## Explicit limits / rollout blockers
This protects clients using the new RPC. An old client or manual generic transaction writer does not acquire the recurring lock; a concurrent generic write cannot be inferred to be the same scheduled payment. Retire old recurring clients before activation. No automatic historic backfill or deduplication. Receipt tombstones are internal and not yet surfaced in every forecast/read model; after delete/edit/restore a historical view may still offer an action which the RPC safely rejects. Backup/restore lifecycle for receipts, reconciliation UX for tombstones, live ACL/schema drift and old-client cutover need verification before production activation. Existing backup format is unchanged, and receipts intentionally survive restore; no destructive rollback or data reset is implied. Do not deploy the frontend before the reviewed migration is available. No Production SQL execution or merge is authorized.

## Validation
Disposable PostgreSQL tests must exercise the canonical baseline plus the additive package; existing frontend Quality Gate remains required. Production readiness is separate from fixture CI.
