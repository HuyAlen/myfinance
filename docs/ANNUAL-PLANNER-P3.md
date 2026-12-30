# Annual Planner P3 — financial integration

A sheet KPI is either manual (unchanged) or automatically read from finance data.

## Link contract
Optional `metricLink` on a sheet inside the existing JSON v1 document; **no SQL migration**.
`{ source, refId, target, direction, currency: "VND", scope }`. Empty `refId` means all.
Manual fields are kept while linked, so switching back to manual restores them.
Nothing is written to any finance table.

## Sources and formulas
| Source | Type | Value |
|---|---|---|
| wallet | balance | all: spendable balance (excludes legacy investment wallets); or one wallet |
| savings | balance | sum of savings balances, or one |
| goal | balance | canonical goal funding snapshot (one goal, as on the Goals page) |
| investment | balance | current value of the portfolio or one item (Forex excluded) |
| debt | balance | remaining debt; progress is repayment from original principal |
| income | flow | plan-year income, optionally one category |
| expense | flow | plan-year real expense (excludes saving/investment allocation and transfers; the total includes Forex fees) |

## Time and scope
- Balances are live, so they are evaluated only in the current plan year. Past years show no data
  (no per-source year-end balance exists); future years show today's balance as reference only.
- Flows cover 01/01–31/12 of the plan year; future years show no data.
- A plan is private per login while finance data follows the active household. A link stores the
  workspace owner it was made in and shows no data in any other workspace.
- Deleted, empty or unreadable sources show a state, never zero.

## Sync
Each needed domain is read once per workspace and year, and reread on finance realtime events or
"Làm mới". The "last updated" time is when this device read the data; values are not stored.
