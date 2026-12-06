# P17 — Mobile Interaction Reliability

## Root causes and remediation
- B01: scroll-hide maintained a React hidden state and a different effect-local hidden state. A reset could leave CSS pointer-events disabled. Retire auto-hide by approved design: stable fixed native navigation, no DOM geometry heuristic, inert changes, scroll listener or translation. Real blocking overlays and immersive mode still take precedence.
- B02/B03: unconsumed drag-click suppression and lost capture, plus first-drag replacement of the trigger DOM. One stable button and wrapper; fresh pointerdown resets click suppression, keyboard activation remains native; handle pointer cancellation, lost capture, window release, backgrounding and orientation. Ref/rAF drag updates are preserved.
- B04: viewport width/height alone ignored visual offset, actual nav bounds and keyboard-only viewport changes. Measure the actual nav, follow visual viewport resize/scroll, preserve the persisted drag location across temporary resize, and fit a scrollable nonmodal action panel.
- B05: multiple subscribers overwrote a shared suppression boolean. Use independent leases; only the last release reveals the FAB. Unmount closed sidebar backdrop, retire header/More overlays after route changes and BFCache restoration.
- No dependency, migration, finance calculation, ledger write, permission or navigation-route changes. More and genuine modal backdrops still dismiss/contain interactions intentionally. Legacy scroll-hide-specific source contracts are replaced by the new always-visible requirement, not skipped. The unused pure scroll algorithm and its existing tests remain as historical behavior tests.

## Acceptance checklist (authenticated Safari / installed PWA)
Use exact candidate and record viewport, OS/browser, route and screenshot/video.
1. Navigate Dashboard → Transactions → Wallets → Goals → More, scroll deeply on each, tap every bottom nav item once, no double tap required.
2. Open and dismiss More, sidebar, header search/date/account/notification surfaces, confirm real dialogs still block their background and leave no overlay after close.
3. Tap Quick Action, choose Add transaction and Transfer, cancel/save and repeat same route at least ten times. Use test account/disposable data.
4. Drag the FAB on first load and again with a saved coordinate; verify no click after drag, first subsequent tap opens it. Interrupt touch via app switch, rotation, blur and pointer cancellation.
5. Open/close keyboard, rotate portrait/landscape, resume from back/forward cache, reopen Quick Action, confirm actual hit targets with elementFromPoint if a tap fails.
6. Verify 320/375/390/430 widths, desktop, multiple modal owners, theme/seasonal overlays and Financial World immersive behavior. No phantom blocking layer, no financial-data regression.
7. Full CI and real authenticated device acceptance are separate gates. Source/pure unit tests do not establish the original intermittent iPhone defect has been reproduced or eliminated on hardware.

## CI contract reconciliation
The first exact-head CI passed TypeScript and ESLint, and 3428/3452 tests. The 24 failed assertions in nine prior source-contract files pin retired gesture flags, duplicate FAB render branches, fixed panel dimensions, focus-call syntax, and the single-owner suppression setter. Update those contracts to enforce the P17 replacements while preserving action definitions, soft-blue styling, native focus, compact normal-width labels and no backdrop. Restore single-line labels at the normal panel width; allow wrapping only in a truly narrow viewport. Add normal-width, narrow viewport and below-FAB placement unit tests. No checks disabled or test suites skipped.
