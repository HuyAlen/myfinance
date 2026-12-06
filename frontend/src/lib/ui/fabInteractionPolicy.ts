/** Small, framework-independent state machine: a drag may suppress only its
 * own trailing pointer click. A fresh physical pointerdown always starts
 * a new gesture, and keyboard/assistive activation remains independent. */
export function createFabGestureGate() {
  let pointerId: number | null = null;
  let suppressPointerClick = false;
  return {
    begin(id: number, primary: boolean, button: number): boolean {
      if (!primary || button !== 0 || pointerId !== null) return false;
      pointerId = id;
      suppressPointerClick = false;
      return true;
    },
    owns(id: number): boolean {
      return pointerId === id;
    },
    active(): number | null {
      return pointerId;
    },
    end(id: number, suppress: boolean): boolean {
      if (pointerId !== id) return false;
      pointerId = null;
      suppressPointerClick = suppress;
      return true;
    },
    allowClick(detail: number): boolean {
      if (detail === 0) return true;
      if (pointerId !== null) return false;
      if (!suppressPointerClick) return true;
      suppressPointerClick = false;
      return false;
    },
  };
}

/** Independent ownership prevents a closed dialog (or inactive subscriber)
 * from unlocking the FAB while another dialog is still open. */
export function createFabSuppressionRegistry(notify: (suppressed: boolean) => void) {
  const owners = new Set<symbol>();
  return (owner: symbol, suppressed: boolean) => {
    const previous = owners.size > 0;
    if (suppressed) owners.add(owner);
    else owners.delete(owner);
    const current = owners.size > 0;
    if (current !== previous) notify(current);
  };
}
