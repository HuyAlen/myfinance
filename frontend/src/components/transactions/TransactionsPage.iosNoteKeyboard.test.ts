import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveTransactionEditorViewport,
  resolveTransactionEditorScrollDelta,
} from "@/src/lib/transactions/transactionEditorViewport";

describe("transaction editor iOS keyboard geometry", () => {
  it("uses the actual keyboard-shrunken viewport including Safari's pan offset", () => {
    expect(resolveTransactionEditorViewport({ height: 329.9, offsetTop: 267, scale: 1 }))
      .toEqual({ height: 329, top: 267 });
  });

  it("restores the full viewport when the keyboard closes", () => {
    expect(resolveTransactionEditorViewport({ height: 844, offsetTop: 0, scale: 1 }))
      .toEqual({ height: 844, top: 0 });
  });

  it("clamps overscroll, allows intentional zoom, and handles unavailable/invalid geometry", () => {
    expect(resolveTransactionEditorViewport({ height: 320, offsetTop: -10, scale: 1 }))
      .toEqual({ height: 320, top: 0 });
    expect(resolveTransactionEditorViewport({ height: 320, offsetTop: 30, scale: 1.5 })).toBeNull();
    expect(resolveTransactionEditorViewport({ height: 0, offsetTop: 0, scale: 1 })).toBeNull();
    expect(resolveTransactionEditorViewport({ height: 320, offsetTop: NaN, scale: 1 })).toBeNull();
    expect(resolveTransactionEditorViewport(undefined)).toBeNull();
  });

  it("reveals an obscured note by scrolling only the form body", () => {
    const body = { top: 320, bottom: 540 };
    expect(resolveTransactionEditorScrollDelta({ top: 510, bottom: 552 }, body)).toBe(24);
    expect(resolveTransactionEditorScrollDelta({ top: 300, bottom: 342 }, body)).toBe(-32);
    expect(resolveTransactionEditorScrollDelta({ top: 370, bottom: 412 }, body)).toBe(0);
  });

  it("does not oscillate when the body is barely taller than the field", () => {
    expect(resolveTransactionEditorScrollDelta({ top: 101, bottom: 141 }, { top: 100, bottom: 142 })).toBe(0);
    expect(resolveTransactionEditorScrollDelta({ top: 101, bottom: 141 }, { top: 100, bottom: 100 })).toBe(0);
  });
});

describe("transaction editor keyboard integration contract", () => {
  const source = readFileSync(path.resolve(__dirname, "TransactionsPage.tsx"), "utf8").replace(/\r\n/g, "\n");
  it("portals the Create/Edit dialog above the finance shell without a document scroll", () => {
    expect(source).toContain("isFormOpen && createPortal(");
    expect(source).toContain("document.body,");
    expect(source).toContain("layer.style.top =");
    expect(source).toContain("layer.style.height =");
    expect(source).toContain("body.scrollTop += delta");
    expect(source).toContain("panel?.focus({ preventScroll: true })");
  });

  it("subscribes only while open and releases viewport and focus listeners", () => {
    expect(source).toContain("if (!isFormOpen) return;");
    for (const event of ["resize", "scroll"]) {
      expect(source).toContain(`viewport?.addEventListener("${event}", scheduleEditorViewport)`);
      expect(source).toContain(`viewport?.removeEventListener("${event}", scheduleEditorViewport)`);
    }
    expect(source).toContain('body.addEventListener("focusin", scheduleEditorViewport)');
    expect(source).toContain('body.removeEventListener("focusin", scheduleEditorViewport)');
    expect(source).toContain("window.cancelAnimationFrame(frame)");
  });

  it("keeps both expense/income and transfer notes on the same 16px input", () => {
    expect(source.match(/label="Ghi chú"/g)).toHaveLength(2);
    const input = source.slice(source.indexOf("function FormInput("), source.indexOf("function FormSelect("));
    expect(input).toContain("style={{ fontSize: 16 }}");
    expect(input).not.toContain("text-[15px]");
    expect(input).not.toContain("sm:text-sm\"\n      />");
  });

  it("keeps the editor compact and its actions outside the scroll body", () => {
    expect(source).toContain("layer.dataset.compact");
    expect(source).toContain("group-data-[compact=true]/transaction-editor:sr-only");
    expect(source).toContain("overflow-y-auto overscroll-contain");
    const formStart = source.indexOf('id="transaction-form"');
    const formEnd = source.indexOf("</form>", formStart);
    expect(formStart).toBeGreaterThan(-1);
    expect(formEnd).toBeGreaterThan(formStart);
    expect(source.indexOf('form="transaction-form"', formEnd)).toBeGreaterThan(formEnd);
  });
});
