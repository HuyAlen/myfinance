# MyFinance P3 — Professional Mobile UX

## Application scope
- Shared AppModal and ConfirmDialog follow the existing app-height variable, constrain scrollable content, use safe-area spacing and 44px close/actions. Registered dialogs contain keyboard Tab, handle Escape at the top of the stack and restore focus when the triggering element still exists. Existing confirmation re-entry guard is retained.
- Transaction CRUD modal follows app-height with pinned header/footer and independently scrolling form; existing submit/session behavior stays unchanged.
- Currency input exposes a label/error association. Formatted date text uses the existing ISO parsing and checks supplied min/max in both entry paths. SaveError wraps long text and uses existing dark-mode semantic colors.
- Toast feedback is visible instead of console-only. Up to three notices; duplicates coalesce. Success/info auto-dismiss, paused while hovered/focused; errors/warnings require dismissal or queue eviction. Account/workspace-scoped callbacks reject late messages from old scopes.
- Dashboard long supporting values may wrap rather than clip; the five operating KPIs retain complete one-line signed VND values with bounded inner horizontal scrolling for exceptional long numbers (no isolated currency sign); Budget evidence displays the exact months and wraps long notes/amounts. Existing calculation and period semantics remain untouched. Vietnamese metadata encoding repaired.
- No new dependency, SQL migration, RLS change or production financial mutation.

## Verification boundaries
Unit, SSR markup and source contracts are application checks, not real iPhone/Safari or assistive technology tests. Native keyboard, scroll, long amounts, zoom, dark mode, nested/custom overlays, route transitions and workspace switching still require browser/device acceptance. Only the shared/transaction dialogs changed; not every page's custom popup is standardized. P0 database integrity gates and P2 production timing benchmarks remain separate.
