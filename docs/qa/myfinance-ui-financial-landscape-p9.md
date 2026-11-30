# P9 — Final UI/UX, Performance & Production Readiness Audit
Baseline 0d75102177d48bf26ee215018e737726ff7b3d49. Post-merge Main CI 46354759693: 3209/3209 tests, 441 files, TypeScript, ESLint, 33/33 static pages, build PASS. This is not authenticated browser or production data evidence.

## Source audit and hardening
| ID | Finding | P9 change | Verification |
| --- | --- | --- | --- |
| P9-01 | Owner-only before/after checks could miss A→B→A cache changes while concurrent reads are outstanding | Monotonic revision for changes/invalidation; loader checks same revision before and after reads; unchanged background refresh does not bump revision | Actual loader tests with fake services; household cache tests; existing RLS unchanged |
| P9-02 | Draw paths could submit while document hidden even though animation stopped | Gate draw on visibility, preserve latest neutralized state, repaint on return; avoid equivalent-state GPU submissions | Engine tests using real Three geometry, simulated renderer/DOM and frame clock |
| P9-03 | Partial startup failure after GPU allocation could strand renderer, canvas or listener | Reverse acquisition cleanup stack; independent release; context failure and capture guards | Simulated observer failure, dispose and context loss tests |
| P9-04 | Pixel ratio change reallocates backing canvas and can leave a blank last frame | Immediate repaint after one-way downgrade | Fake renderer marks canvas blank on reallocation |
| P9-05 | Nonfinite canonical flow could show inconsistent river and weather; currency formatting could surface invalid amounts | Finite presentation guard; no change to canonical finance formulas | Unit regressions |
| P9-06 | P8 stacking rule also matched narrow desktop content with expanded sidebar; hybrid pointer change could hide touch exit | Scoped desktop compact restore and active touch exit override | Source audit, browser QA still required |

Scope revision is a client-side consistency fence, not new authorization; it does not certify server RLS or prevent every possible external multi-session change. Existing full-read APIs and immutable historical source rules retained. No schema, migration, dependency, production mutation, new external assets or canonical calculation changes.

## Remaining release evidence (not run here)
Use a disposable or authorized test workspace with known current/previous/missing snapshots and no real financial values in screenshots.
- Desktop Chrome/Edge: 1366×768, 1440×900, 1920×1080, expanded and collapsed sidebar, 125%/200% zoom, normal and immersive. Check all eight metric labels and action controls; no clipping/overlap; no-scroll only when available space suffices.
- iPhone Safari and Android Chrome: 320/375/390/430 CSS px, portrait/landscape, browser bar and safe areas; one scroll owner; opt-in touch rotate/pinch, no tap after drag; disable touch restores scroll/browser zoom; keyboard/voice accessibility.
- History: current/previous/missing/future months, rapid switching and workspace A→B→A; verify snapshot captured time and ledger totals against read-only authorized fixtures. Mask before/after switching and during loading; no stale amounts, ratios, budget or weather.
- Lifecycle: toggle 3D/2.5D and fullscreen 20 times, leave/return route, background/foreground, reduced motion, context loss; confirm one canvas and no detached canvas growth. Sample Chrome performance/heap tools, real-device frame delivery, long tasks, GPU/energy usage, mobile idle 8 seconds. No asserted FPS, RAM or battery savings until measured.
- Dark/light/forced colors, keyboard focus, screen-reader labels, no English product copy, tap targets and semantic color-independent labels. Validate deployment commit and authenticated smoke separately.
- Rollback: revert P9 PR through normal reviewed CI; no DB rollback needed.

## Gate decision
Baseline automated gate PASS. P9 candidate automated gate pending until exact SHA full CI. Authenticated device QA and deployment verification remain OPEN; do not mark production readiness fully complete based solely on CI.
