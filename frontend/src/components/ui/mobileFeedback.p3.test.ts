import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AppModal from "./AppModal";
import ConfirmDialog from "./ConfirmDialog";
import { CurrencyInput, formatCurrencyInput, parseCurrencyInput } from "./CurrencyInput";
import { SaveError } from "./SaveError";
import FormattedDateInput from "./FormattedDateInput";
import { ToastFeedbackCard } from "./ToastProvider";
import { normalizeToast } from "@/src/lib/ui/toastQueue";

// Server-rendered markup only: the client must not require project credentials.
vi.mock("@/src/lib/supabase", () => ({ supabase: {} }));

const noop = () => undefined;
const read = (file: string) => readFileSync(path.resolve(__dirname, "../..", file), "utf8");
const attr = (html: string, attribute: string) => html.match(new RegExp(attribute + '="([^"]+)"'))?.[1];

describe("P3 shared mobile controls — real server-rendered markup and source contracts", () => {
  it("uses a unique labelled/described dialog, 44px close and one internal scroll body", () => {
    const props = {open:true,onClose:noop,title:"Thêm",description:"Nội dung",children:createElement("input",{name:"amount"})};
    const html = renderToStaticMarkup(createElement("div", null, createElement(AppModal,props), createElement(AppModal,{...props,title:"Sửa"})));
    const labels = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map(match => match[1]);
    expect(labels).toHaveLength(2);
    expect(new Set(labels).size).toBe(2);
    for (const id of labels) expect(html).toContain('id="'+id+'"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-describedby=');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('h-(--app-height)');
    expect(html).toContain('data-finance-dialog-body="true"');
    expect(html).toContain('overflow-x-hidden overflow-y-hidden');
    expect(html).toContain('overflow-x-hidden overflow-y-auto');
    expect(html).toContain('size-11');
    expect(renderToStaticMarkup(createElement(AppModal,{...props,open:false}))).toBe("");
  });
  it.each([["danger","bg-rose-600"],["warning","bg-amber-800"],["info","bg-blue-600"]] as const)("uses the %s confirmation tone without changing action semantics", (variant, color) => {
    const html = renderToStaticMarkup(createElement(ConfirmDialog,{action:{title:"Xác nhận",variant,onConfirm:noop},onCancel:noop}));
    expect(html).toContain(color);
    expect(html).toContain("aria-describedby=");
    expect(html).toContain("min-h-11");
    expect(html).toContain("Hủy");
    expect(html).toContain("Xác nhận");
    expect(html).toContain("overflow-x-hidden overflow-y-auto");
    expect(html).toContain("z-110");
  });
  it("keeps currency digits unchanged and associates the label and error with the input", () => {
    const html = renderToStaticMarkup(createElement(CurrencyInput,{label:"Số tiền",value:"1250000",onChange:noop,error:"Không hợp lệ",required:true}));
    const label = attr(html,"for");
    const description = attr(html,"aria-describedby");
    expect(label).toBeTruthy();
    expect(html).toContain('id="'+label+'"');
    expect(description).toBeTruthy();
    expect(html).toContain('id="'+description+'"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('inputMode="numeric"');
    expect(parseCurrencyInput(formatCurrencyInput("1250000"))).toBe("1250000");
  });
  it("keeps native ISO date boundaries and a 16px mobile text input", () => {
    const html = renderToStaticMarkup(createElement(FormattedDateInput,{id:"date",value:"2026-12-15",onChange:noop,format:"dd/mm/yyyy",min:"2026-01-01",max:"2026-12-31"}));
    expect(html).toContain('value="15/12/2026"');
    expect(html).toContain('min="2026-01-01"');
    expect(html).toContain('max="2026-12-31"');
    expect(html).toContain("text-base");
    expect(html).toContain("sm:text-sm");
    const source = read("components/ui/FormattedDateInput.tsx");
    expect(source).toContain("parsed !== null && withinBounds(parsed)");
    expect(source).toContain("next && !withinBounds(next)");
  });
  it("shows actionable error and success feedback rather than console-only output", () => {
    const error = renderToStaticMarkup(createElement(ToastFeedbackCard,{notice:normalizeToast({message:"Lỗi lưu",variant:"error"},1),onDismiss:noop}));
    const success = renderToStaticMarkup(createElement(ToastFeedbackCard,{notice:normalizeToast({message:"Đã lưu",variant:"success"},2),onDismiss:noop}));
    expect(error).toContain('role="alert"');
    expect(error).toContain("Lỗi lưu");
    expect(error).toContain('aria-label="Đóng thông báo"');
    expect(success).toContain('role="status"');
    expect(success).toContain("Đã lưu");
    const saveError = renderToStaticMarkup(createElement(SaveError,{message:"Lỗi",onDismiss:noop}));
    expect(saveError).toContain('role="alert"');
    expect(saveError).toContain("[overflow-wrap:anywhere]");
    expect(saveError).toContain("size-11");
  });
  it("scopes async feedback, keeps dialog controls and preserves complete amounts", () => {
    const toast = read("components/ui/ToastProvider.tsx");
    expect(toast).toContain("if (activeScopeRef.current !== scope) return;");
    expect(toast).toContain("notices.filter(notice => notice.scope === scope)");
    expect(toast).not.toContain("console.log");
    const dashboard = read("components/dashboard/DashboardPage.tsx");
    for (const marker of ["hero-net-worth","hero-mini","daily-metric","mini-stat"]) {
      const start = dashboard.indexOf('data-dashboard-number="'+marker+'"');
      expect(start).toBeGreaterThanOrEqual(0);
      const region = dashboard.slice(start,dashboard.indexOf("title=",start));
      expect(region).toContain("[overflow-wrap:anywhere]");
      expect(region).not.toContain("whitespace-nowrap");
    }
    const kpiStart = dashboard.indexOf('data-dashboard-number="kpi"');
    expect(kpiStart).toBeGreaterThanOrEqual(0);
    const kpi = dashboard.slice(kpiStart, dashboard.indexOf("title=", kpiStart));
    expect(kpi).toContain("max-w-full overflow-x-auto whitespace-nowrap");
    expect(kpi).toContain('data-dashboard-kpi-value="full-vnd"');
    const transaction = read("components/transactions/TransactionsPage.tsx");
    expect(transaction).toContain("h-(--app-height) overflow-x-hidden overflow-y-hidden z-100");
    expect(transaction).toContain("containFinanceDialogTab(event, panel)");
    expect(transaction).toContain("if (!isTopFinanceDialog(panel)) return;");
    expect(transaction).toContain("setIsFormOpen(false);");
  });
});
