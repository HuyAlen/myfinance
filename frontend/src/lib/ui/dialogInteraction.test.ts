import { describe, expect, it } from "vitest";
import { isTopFinanceDialog, registerFinanceDialog, resolveDialogTabTarget } from "./dialogInteraction";

describe("P3 dialog keyboard boundaries", () => {
  it.each([
    [3, 0, true, 2], [3, 2, false, 0], [3, 1, false, -1],
    [3, 1, true, -1], [3, -1, false, 0], [3, -1, true, 2],
    [1, 0, false, 0], [1, 0, true, 0], [0, -1, false, -1],
  ] as const)("chooses focus boundary %i %i %s -> %i", (count, active, backwards, expected) => {
    expect(resolveDialogTabTarget(count, active, backwards)).toBe(expected);
  });
  it("allows only the top registered dialog to close; releasing nested confirmation restores ownership", () => {
    // Identity-only fixture: registration does not need a browser DOM.
    const form = {} as HTMLElement;
    const confirm = {} as HTMLElement;
    const releaseForm = registerFinanceDialog(form);
    const releaseConfirm = registerFinanceDialog(confirm);
    try {
      expect(isTopFinanceDialog(form)).toBe(false);
      expect(isTopFinanceDialog(confirm)).toBe(true);
      expect(releaseConfirm()).toBe(true);
      expect(isTopFinanceDialog(form)).toBe(true);
      expect(releaseConfirm()).toBe(false);
    } finally { releaseConfirm(); releaseForm(); }
    expect(isTopFinanceDialog(form)).toBe(false);
  });
  it("does not treat a removed underlying panel as the top dialog", () => {
    const form = {} as HTMLElement;
    const confirm = {} as HTMLElement;
    const releaseForm = registerFinanceDialog(form);
    const releaseConfirm = registerFinanceDialog(confirm);
    try {
      expect(releaseForm()).toBe(false);
      expect(isTopFinanceDialog(confirm)).toBe(true);
      expect(releaseConfirm()).toBe(true);
      expect(isTopFinanceDialog(form)).toBe(false);
      expect(registerFinanceDialog(null)()).toBe(false);
    } finally { releaseConfirm(); releaseForm(); }
  });
});
