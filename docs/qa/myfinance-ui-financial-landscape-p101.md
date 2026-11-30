# P10.1 — Living Citizens & Ambient Population

Base main 5501b1e4961ad4920ac7a277c8d9b5d56381d8a4; post-merge P9 CI 46356010902 PASS, 3228 tests/443 files. P9.1 authenticated production and real-device acceptance is still open.

## Scope
- Procedural decorative low-poly people, fixed wardrobe palette and 8 desktop / 4 compact routes. Citizens occupy existing solid surfaces: house porch and side, raised garden aisles, bridge deck, river banks and forest edge. Authored narrow analytic loops, not physics/pathfinding. The route heights use the existing geometry surfaces; actual clipping/visual scale require browser verification.
- Two InstancedMesh batches, 5 box parts and one faceted head per person (640 desktop / 320 compact triangles). Reused matrices; no added shadow casting, texture, dependency, RAF chain or network asset. No user data, finance amounts, selection, weather, raycast target or status meaning in citizen behavior.
- Existing animation/visibility/reduced-motion/idle policy controls walking. Paused and economy tiers use static poses, hidden citizens skip animation. No new draw scheduling. Separate Vietnamese native toggle under Chú giải, preference in page state across period/workspace changes; no persisted preference. Toggle repaints once without rebuilding engine. Existing 2.5D fallback has no people.
- Tests cover route bounds, motion, geometry counts, finance independence, hide/show, economy/static, actual engine toggle/visibility/disposal with fake GPU/DOM, SSR and preference wiring. No real FPS or device measurement is asserted.

## Acceptance checklist
1. Compare 1366x768, 1440x900 and 1920x1080 scenes, normal/fullscreen; zoom and tour all 8 regions. Ensure characters readable but never obscure metrics, warning or flag.
2. Inspect foot contact and clipping in each route, especially raised plot aisle, bridge rails and house porch. No visible walking through solid objects or off edge; adjust route coordinates after actual browser evidence if needed.
3. Toggle population on/off during motion, privacy mask, time travel, 3D/2.5D switch and viewport rotation; confirm same data and camera, same renderer, no extra canvas. Verify hide/show preference across month changes, reduced-motion, hidden tab, mobile idle and economy.
4. Real-device iPhone/Android compare frame time, long tasks, heap and GPU draw calls before/after. No new authenticated production data access or mutation. No migration/dependencies. Rollback via revert PR; no DB rollback.
5. Full exact-candidate CI required; P9.1 production domain and authenticated browser acceptance remain separate unresolved gates.
