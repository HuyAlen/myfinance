# P10.5 — Dynamic Weather & Environmental Reactions

Base main aeacdcf2582fd1f074ecd491bf910b75f01c94d1. P10.4 PR CI 46395617240 passed 3288 tests / 456 files; post-merge CI 46396334539 completed success. Production alias, authenticated browser and real-device acceptance from P9.1 remain open.

## Scope and safety
- Retains P5 exact sign-only weather categories, labels and toggle. No actual forecast, magnitude-derived effect, finance health rating or external request. Fixed neutral/sunny/cloudy/rain reactions compose with P10.4 local daylight.
- Rain: one lake splash line batch (8 rings desktop / 4 compact; 12 segments each); wet road material, altered surface reflectivity, one instanced umbrella batch attached to existing pedestrian transforms (8/4, 16 triangles each). No new pick targets, lights, shadows, assets or route/count changes. Separate lake material leaves the financial gauge unchanged; canonical river hue is unchanged by reaction.
- Sun raises water reflectivity; cloudy sky uses slower cloud drift; rain increases coordinated tree, flag and cloud wind amplitude/frequency. Flying wildlife uses reduced wing/bob amplitude, not slower horizontal speed or relocation; fish and ducks retain their original motion. No cumulative weather state or altered path clock.
- Existing category update synchronously clears rain buffers, umbrella visibility and matrices, wet material and flight modulation on neutral. No hidden historical rain transition. Reuses the existing pause/visibility/idle/tier/disposal gates. New wind/splash movement becomes static in economy; no additional frame owner, timer or dependency. Static rain gear remains visible if citizens are enabled. SVG fallback adds static rain rings, sun reflection and weather-adjusted durations under the existing reduced-motion guard; no actors in fallback.
- 15 new tests: policy 4, actual scene reactions 6, engine lifecycle 2, SSR contracts 3. Existing suites unchanged. Expected full 3303 tests / 459 files. No migration, data or formula changes.

## Remaining QA
- Verify authored umbrella hand contact, clipping against heads/rails/roof, splash and waterline placement, wet material readability, day/night reflections, and reduced flying motion in browser. Sampled geometry bounds are not rendered collision evidence.
- Verify neutral/mask/off and period/workspace changes mid-animation, independent citizen/transport/wildlife controls, motion pause, economy, hidden tabs, time modes and 2.5D fallback. Weather is not a statement of financial health or a real forecast.
- Compare actual frame delivery, GPU memory/draw calls, and battery across desktop, iPhone and Android. No real FPS or performance benefit claimed before measurement.
- Full exact-candidate CI before merge. P9.1 production acceptance remains separate. Normal reviewed revert is the rollback; no database changes.
