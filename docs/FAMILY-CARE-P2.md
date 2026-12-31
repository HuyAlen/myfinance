# Family Care P2 — daily care tracker (removed)

The daily tracker (meal, milk, sleep, diaper and activity logs, sleep timer, diary timeline and
charts) was removed from the app to keep Family Care simple.

## What happens to the data
- Nothing is deleted. Existing `care-<YYYY-MM>` rows stay in `family_care_documents` under the same
  owner-only RLS; the app no longer reads or writes them.
- No migration accompanies the removal. `family-care-p2.sql` stays in the repository because
  production has applied it and `family-care-p3.sql` still allows the `care-` names.
- Restoring the feature means restoring the code from before the removal; the rows would be read as before.
