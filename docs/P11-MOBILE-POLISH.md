# P11 mobile layout polish

UI-only follow-up on the unified Goals workspace. No changes to the simulation
engine, financial storage, Supabase schema, RLS, or existing GoalsPage CRUD.

- Longer center tab receives more width at phone sizes, no forced line breaks.
- Compact section headers, icon-only mobile refresh with accessible full label.
- Exact amounts use container-relative type sizing and local horizontal scrolling
  for extreme values, rather than rounding, clipping or breaking currency lines.
- Goal/event/result amounts use aligned labels and full values; saved actions
  occupy one three-button row. Full-width monetary inputs remain usable on small
  phones; numeric assumptions use two columns.
- Secondary explanations are expandable; missing data and hypothetical-data
  warnings remain visible. Long user-authored names and error messages may wrap.
- Chart uses smaller labels, controlled tick density and compact legend.

Automated coverage: sizing and source contracts plus existing full regression.
Manual acceptance still required on real mobile: 320, 375, 390 and 430 CSS px,
large VND amounts, long goal/scenario names, all three tabs, keyboard, actions,
comparison chart, and no page-level horizontal overflow. Verify desktop too.
