# Financial landscape — daylight status fix

Baseline: ad59c9615594f2a162237202e7574a73b23c4dbc.

Reported at 23:05: the renderer correctly displayed a night scene, but the header displayed the sunny financial-weather category as "Nắng". The category represents the sign of operating net cash flow, not a literal current weather report.

Use the existing scene daylight phase and corresponding sun/moon/sunrise/sunset icon in the compact header, followed by only the financial signal. Example: Ban đêm · Dòng tiền dương. Keep categorical weather, geometry, lighting, rain, existing clock and all finance calculations unchanged. Masked, disabled and unavailable weather remains neutral. The legend explains that clear-weather effects differ between day and night and that weather is an illustration, not a forecast.

Nine new source/SSR integration cases cover four daylight phases, three night cash-flow states, manual overrides, and neutralization. Full CI required; actual iPhone browser acceptance pending. No production data or schema changes.
