# P10.3 — Living Wildlife & Nature Animation

Base main 190ac9a747c00f0b7a81e9638893d8f54b214a9d. P10.2 PR CI 46391632542 PASS (3258 tests/449 files); post-merge CI 46392267042 in progress at initial inspection. Authenticated production/browser acceptance from P9.1 remains open.

## Scope
- Fixed decorative birds, butterflies, near-surface fish and ducks. Desktop 4/3/3/2 (12); compact 2/1/1/1 (5). Analytic bounded routes, wing flap, tail motion and bob, no random or financial-dependent population. Birds above existing mountain peaks, butterflies on garden/forest edges, fish and ducks on separate lake lanes. Fish bodies intersect the water surface with visible backs/fins: no transparent lake or simulated underwater view.
- Two InstancedMesh batches (18 body + 19 wing/tail instances desktop, 8 + 8 compact; 379/168 geometric triangles before double-sided rendering). No extra shadows, textures, dependencies, pick targets or independent animation scheduler. Reuses existing tier, idle, reduced-motion and visibility policies. Capped local travel clock avoids catch-up after pauses and disables animation in economy or hidden population. Uses existing scene disposal and unwinds newly allocated wildlife if initialization fails.
- Independent native Vietnamese hide/show control in Chú giải, preference retained in page state across period/workspace remounts; no persisted setting. 2.5D fallback unchanged. No finance data, formula, authorization or storage changes. No migration or production write.
- 15 added tests: paths (4), real Three geometry (6), simulated engine lifecycle (2), SSR integration (3). Target full 3273 tests / 452 files.

## Acceptance
- Verify natural animal size and colors, wing and tail motion, lake contact, visibility and clipping against mountain/clouds/label overlay, especially 1366x768, fullscreen and small mobile screens. Numeric clearance is a sampled geometric check, not proof of no collisions in real rendering.
- Verify independence of wildlife/citizens/transport toggles, privacy and history; no stale financial signal; same canvas and camera. Verify economy, reduced motion, idle, hidden tabs, fallback, repeated mount/unmount and context loss on real browser/device.
- Compare GPU draw calls, frame delivery, heap and battery against P10.2 on authorized test devices. No actual FPS or resource savings claimed without measurements. Full exact-candidate CI required before merge; P9.1 production domain and authenticated acceptance remain open.
