# P10.2 — Living Vehicles & Boats

Base main 39b91e0a9b8cabc14453c4d57bdf62b63a250149. P10.1 post-merge CI 46390611231 success. P9.1 production domain and authenticated device acceptance remain open.

## Scope
- One decorative narrow stadium road on the existing clear strip between raised investment garden and budget house pad. Two miniature cars on desktop, one compact; half-track separation and constant distance-based speed, visible wheel rotation via hub marks. Authored path clearance checks against P10.1 pedestrian-route rectangles, not a physics or collision simulation.
- One miniature boat on both tiers. Closed two-lane curve derived from the exact river centerline used by water mesh; no teleport at ends, no waterfall crossing. Fixed wake strips only while moving. Boat direction, number and speed do not encode operating cash flow or other finance values.
- Three instanced batches plus one road mesh; desktop 544 vehicle triangles + 128 road triangles; compact 308 + 128. No textures, new shadows, dependencies, remote assets or new animation owner. Reused transform objects. Existing 2.5D fallback unchanged.
- One native Vietnamese visibility toggle in Chú giải. Independent of citizen visibility and persisted only in page state across month/workspace remounts. Road remains visible when transport hidden. Existing reduced-motion, idle, visibility, economy and disposal gates; local capped travel clock avoids catch-up after pauses. No finance writes, formula, migration or production mutation.
- 15 new tests: route policy (4), real Three scene batches (6), engine lifecycle (2), SSR integration (3). Target 3258 tests, 449 files.

## Acceptance
- Confirm actual car/body scale, wheel roll, road contact, turning, pedestrian separation, boat/wake clipping, waterline and label readability in normal/fullscreen and camera tour. Numeric sampled clearance is not proof of visual collision-free animation.
- Toggle transport independently of citizens, motion, weather, privacy, history, fallback and fullscreen; verify one canvas and unchanged financial labels, no stale state.
- Verify compact and economy tiers on real iPhone/Android, hidden tabs, idle eight seconds, reduced motion, context loss, repeated renderer disposal. Measure FPS/heap/power separately; no benchmark claims here.
- Full candidate CI required before merge. P9.1 browser/device QA and production alias validation still unresolved. Roll back through normal reviewed PR revert; no database rollback required.
