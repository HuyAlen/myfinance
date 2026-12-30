# Annual Planner P3.1 — KPI history

## Records
`snapshots` is an optional array in the existing JSON v1 document; **no SQL migration**.
Each record copies the KPI name, source, target, direction, currency and workspace, plus value,
progress, state, owner, the local date it represents (`asOf`) and the time it was written.

- **Observed**: made with "Ghi nhận hôm nay", only during the current plan year, after a fresh read.
- **Closing**: income/expense only, for a finished period, cumulative from 01/01 to the period end,
  recomputed from dated transactions as they exist when recorded. Later ledger edits do not change it.
- Balances are never closed: no exact past value exists. `net_worth_snapshots` is not used: its
  monthly row is dated by the server's UTC day and holds aggregates only.
- Nothing is recorded automatically. A period with no record shows "Chưa ghi nhận".

Month, quarter and year views choose the closing record at the period end, otherwise the latest
observation in the period. Change is shown only between records of the same source.

## Integrity and limits
- One record per sheet, kind, date and configuration; records are never replaced or edited.
- At most 600 records per plan year, inside the existing 500 kB document limit.
- Deleting a sheet deletes its history; unlinking keeps it.
- Records of another account or finance workspace are not displayed.
- Append-only is enforced by the application, not the database: the owner of a plan can rewrite
  their own document through the API, and `recordedAt` is the device clock. A separate
  insert-only table with server time would be needed for tamper-evident history (migration).
