# Financial landscape — scene-first layout

Baseline: ff3c621d874f5d5a81d1f54896048deaaf38db2e (mobile detail hotfix).

The reported portrait screenshot shows the expanded history row and six large toolbar buttons above the artwork. This change makes the landscape the focus, without deleting controls or changing financial logic.

- The stable history picker is a closed native disclosure by default; fullscreen/exit remains directly accessible, outside the period-keyed loader. Month navigation, current month and twelve desktop choices are retained.
- The scene header uses a compact row with a direct tour/stop action and one settings disclosure. Renderer switch, reset, movement, amount masking and refresh retain their existing callbacks. The header panel is constrained to content width.
- Rotation and zoom move into one camera disclosure; the explicit touch-mode toggle remains outside it, including the exit when touch mode is active.
- Portrait content up to 600px uses a 4:3 frame for more artwork area. The same renderer and resize lifecycle, SVG fallback, metric buttons, selected-region detail, financial and historical semantics remain. No GPU policy changes.
- Suppress the global floating create launcher only while the landscape page is mounted, via existing cleanup hook. Quick actions on other pages are untouched.
- New source/SSR regression coverage: default collapsed controls, stable month picker and immersive escape, preserved privacy/actions, eight metrics, original engine, responsive CSS and FAB cleanup. These tests do not prove actual device layout.
- Required acceptance: 320/375/390/430px iPhone portrait and landscape, desktop wide/narrow sidebar, live/history, 2.5D/WebGL/failure, open and close all disclosures with touch and keyboard, tour stop, touch exit, immersive exit, hide amounts, no clipping or unintended scroll owner. Compare artwork top and height against the reported baseline. Do not claim browser or physical-device PASS without evidence.
