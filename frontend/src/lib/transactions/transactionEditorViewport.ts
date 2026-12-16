/** Geometry for the transaction editor, independent of the debounced app shell. */
export function resolveTransactionEditorViewport(
  viewport: Pick<VisualViewport, "height" | "offsetTop" | "scale"> | null | undefined,
): { height: number; top: number } | null {
  // Do not fight intentional browser pinch zoom; native zoom remains accessible.
  if (!viewport || !Number.isFinite(viewport.scale) || Math.abs(viewport.scale - 1) > 0.01) return null;
  if (!Number.isFinite(viewport.height) || viewport.height <= 0 || !Number.isFinite(viewport.offsetTop)) return null;
  return {
    height: Math.max(1, Math.floor(viewport.height)),
    top: Math.max(0, viewport.offsetTop),
  };
}

/** Scroll the editor body, never the document, just enough to expose its focused field. */
export function resolveTransactionEditorScrollDelta(
  field: Pick<DOMRect, "top" | "bottom">,
  body: Pick<DOMRect, "top" | "bottom">,
  padding = 12,
): number {
  const available = body.bottom - body.top;
  if (available <= 0) return 0;
  const gap = Math.min(padding, Math.max(0, (available - (field.bottom - field.top)) / 2));
  if (field.top < body.top + gap) return field.top - body.top - gap;
  if (field.bottom > body.bottom - gap) return field.bottom - body.bottom + gap;
  return 0;
}
