# MYFINANCE-P0.2 — AI Privacy & Context Enforcement

Baseline: 5d2483708d0b69d3edcbf42abb2cc1ee38bef0f1.

## Policy
The existing external finance planner/synthesis mixes raw financial context and derived rule insights. Require **both** persisted grants (strict boolean true) and OpenAI provider. Missing/invalid flags, settings read errors, or a changed settings revision fail closed. If either grant is off, route to local rule engine only when fallbackLocal is enabled; otherwise return HTTP 403. This conservative choice intentionally does not provide an OpenAI finance mode with only one grant. Local finance processing and explicit local confirmation endpoints remain independent of external sharing permission.

| Finance context | Rule insights | External finance requests |
| --- | --- | --- |
| false/missing | false/missing | denied |
| false/missing | true | denied |
| true | false/missing | denied |
| true | true | allowed only for verified current OpenAI settings revision |

A separate connection test sends only a fixed static prompt, model identifier and API authorization (no user prompt, history, tools, or finance data). Defaults for new/malformed app settings are OFF. Existing persisted true grants are honored; no migration or retroactive settings modification.

## Egress and history
- One private transport for finance requests, planner retry, synthesis, legacy provider and tool calling; re-read authenticated settings before each request and before model-driven tool execution. No provider-managed conversation or previous_response_id. store:false on all calls; redirects disabled.
- Reject stale revisions. A request already sent before revocation cannot be recalled; this is not a transactional lock across external HTTP and the database.
- History rows are owner-writable under the existing RLS. Server HMAC-seals completed OpenAI turns with a domain-separated key derived from AI_SETTINGS_ENCRYPTION_KEY, binding the user, conversation, consent revision, question ID and actual text. Unsigned, modified, copied, or missing-key history is excluded. Pending actions lack this provenance, so existing pending-action review, confirmation, cancellation and edit guidance are local-only; cancel/recreate to change an existing action.
- Ignore browser-supplied conversation history. Only replay complete, paired, previously successful OpenAI turns from the same settings revision and authenticated conversation. Legacy, local, fallback, interrupted or old-revision history is not replayed automatically. Explicit user text in the current question is sent when both grants are valid. No arbitrary-text DLP guarantee.
- Store user-visible answers and action cards locally, not raw plan/results/reasoning/debug payloads. No raw upstream error bodies in returned API errors, status messages or logs. Redact recognizable credentials before sending; prevent production client-controlled debugging.
- No database schema changes. Existing history stays in the user's database; no retroactive deletion or provider retention guarantee. store:false is a request setting, not a guarantee of zero provider retention. Household workspace authorization remains P0.4.

## Verification
Fixture-only regression tests and existing Quality Gate. Chat and Streaming responses use private, no-store cache headers. The route integration suite runs both real handlers, the Supabase SDK against an in-memory HTTP fixture, real settings/crypto/history/context readers, planner, read tools and provider transport. Global provider fetch is intercepted; no external network calls. The stateless tool-calling runtime rechecks consent for each tool and before publishing a final answer. No live API calls, production database access, migration, or merge.
