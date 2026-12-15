/** Shared keyboard interaction for finance dialogs. DOM access is event/effect-only. */
const stack: HTMLElement[] = [];

export function registerFinanceDialog(panel: HTMLElement | null): () => boolean {
  if (!panel) return () => false;
  stack.push(panel);
  return () => {
    const index = stack.lastIndexOf(panel);
    if (index < 0) return false;
    const wasTop = index === stack.length - 1;
    stack.splice(index, 1);
    return wasTop;
  };
}

export function isTopFinanceDialog(panel: HTMLElement | null): boolean {
  return panel !== null && stack.at(-1) === panel;
}

/** -1 = allow native Tab; otherwise focus that index. With no controls,
 * the caller keeps focus on the panel itself. */
export function resolveDialogTabTarget(count: number, activeIndex: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (activeIndex < 0 || activeIndex >= count) return backwards ? count - 1 : 0;
  if (backwards && activeIndex === 0) return count - 1;
  if (!backwards && activeIndex === count - 1) return 0;
  return -1;
}

export function containFinanceDialogTab(event: KeyboardEvent, panel: HTMLElement | null): boolean {
  if (event.key !== "Tab" || !panel || !isTopFinanceDialog(panel)) return false;
  const focusable = Array.from(panel.querySelectorAll<HTMLElement>(
    'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex], [contenteditable="true"]',
  )).filter(element =>
    element.tabIndex >= 0 && !element.matches(":disabled") &&
    !element.closest("[inert]") && element.getClientRects().length > 0 &&
    window.getComputedStyle(element).visibility !== "hidden",
  );
  const targetIndex = resolveDialogTabTarget(focusable.length, focusable.indexOf(document.activeElement as HTMLElement), event.shiftKey);
  if (focusable.length === 0 || targetIndex >= 0) {
    event.preventDefault();
    (focusable[targetIndex] ?? panel).focus({ preventScroll: true });
  }
  return true;
}
