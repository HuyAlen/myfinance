import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sharedCard = readFileSync(
  resolve(process.cwd(), "src/components/ui/FinanceOverviewKpiCard.tsx"),
  "utf8",
);

const source = readFileSync(
  resolve(process.cwd(), "src/components/investments/InvestmentsPage.tsx"),
  "utf8",
);

function regionBetween(startMarker: string, endMarker: string) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("InvestmentsPage iPhone hierarchy and action ergonomics (INVESTMENTS-MOBILE-POLISH-1)", () => {
  it("matches the budget and savings gradient header and compact mobile typography", () => {
    expect(source).toContain('data-investments-overview="true"');
    expect(source).toContain('bg-linear-to-br from-white via-[#F9FCFF] to-[#F1F6FB]');
    expect(source).toContain('text-[22px] font-black tracking-tight text-[#36536B] sm:text-4xl');
    expect(source).toContain("Quản lý danh mục đầu tư và ngoại hối trong cùng một không gian đầu tư.");
    expect(source).not.toContain("Forex Management");
  });

  it("keeps two compact creation actions and a separate 44px refresh target", () => {
    const hero = regionBetween('data-investments-overview="true"', 'data-investments-overview-grid="true"');
    expect(hero).toContain('data-investments-overview-actions="true" className="grid min-w-0 grid-cols-2 gap-2');
    expect(hero).toContain('aria-label="Làm mới dữ liệu đầu tư"');
    expect(hero).toContain("size-11 shrink-0");
    expect(hero).toContain("onClick={openCreatePortfolioInvestment}");
    expect(hero).toContain("onClick={openCreateAccount}");
    expect(hero).toContain('text-[12px] font-bold leading-4 sm:text-sm">Thêm tài sản');
    expect(hero).toContain('text-[12px] font-bold leading-4 sm:text-sm">Thêm ngoại hối');
  });

  it("shows all four shared KPI cards in a responsive grid with no horizontal rail", () => {
    const grid = regionBetween('data-investments-overview-grid="true"', '</section>');
    expect(grid).toContain("grid grid-cols-2 gap-2.5");
    expect(grid).toContain("xl:grid-cols-4");
    expect(grid.match(/<FinanceOverviewKpiCard\b/g)).toHaveLength(4);
    expect(grid).not.toContain("snap-x");
    expect(grid).not.toContain("overflow-x-auto");
    expect(grid).not.toContain("w-[168px]");
    for (const label of ["Tổng giá trị hiện tại", "Danh mục đầu tư", "Số dư ngoại hối", "Lợi nhuận ngoại hối"]) {
      expect(grid).toContain(`label="${label}"`);
    }
    expect(source).not.toContain("function SummaryCard(");
  });

  it("allows exact amounts to wrap instead of forcing KPI overflow or truncation", () => {
    const metric = regionBetween("function Metric({", "function Field(");
    expect(sharedCard).toContain("wrap-anywhere");
    expect(sharedCard).not.toContain("truncate");
    expect(metric).toContain("wrap-anywhere");
    expect(metric).not.toContain("whitespace-nowrap");
    expect(metric).not.toContain("truncate");
  });

  it("uses compact secondary panels and empty states without oversized fixed heights", () => {
    expect(source).toContain("min-w-0 rounded-2xl border border-[#DCE6EF] bg-white p-3.5 shadow-sm");
    expect(source).toContain('data-ui="portfolio-empty-compact"');
    expect(source).toContain('data-ui="forex-empty-compact"');
    expect(source).not.toContain("min-h-64");
  });

  it("keeps long account names readable rather than ellipsizing them", () => {
    expect(source).toContain("min-w-0 break-words text-[15px]");
    expect(source).not.toContain('className="truncate text-base font-black text-slate-950"');
  });

  it("localizes account statuses instead of exposing raw storage enums", () => {
    expect(source).toContain('if (status === "active") return "Đang hoạt động"');
    expect(source).toContain('if (status === "inactive") return "Tạm ngưng"');
    expect(source).toContain('return "Đã lưu trữ"');
    expect(source).toContain("getAccountStatusLabel(account.status)");
  });

  it("provides iPhone-size edit and delete touch targets on account cards", () => {
    expect(source).toContain('aria-label={`Sửa ${account.name}`}');
    expect(source).toContain('aria-label={`Xóa ${account.name}`}');
    expect(source).toContain("flex size-11 items-center justify-center");
  });

  it("keeps value update, deposit, and withdrawal as one three-action row", () => {
    const start = source.indexOf('{account.transactionCount} giao dịch');
    const end = source.indexOf("</article>", start);
    const cardFooter = source.slice(start, end);

    expect(cardFooter).toContain("grid grid-cols-3 gap-2");
    expect(cardFooter).toContain("Nhập số dư");
    expect(cardFooter).toContain("Cập nhật số dư");
    expect(cardFooter).toContain("Nạp");
    expect(cardFooter).toContain("Rút");
    expect(cardFooter).toContain("min-h-11");
  });

  it("uses Vietnamese section labels for accounts and cash-flow history", () => {
    expect(source).toContain("Danh mục đầu tư");
    expect(source).toContain("Lịch sử nạp/rút");
    expect(source).not.toContain("Cash Flow History");
    expect(source).not.toContain("\n              Accounts\n");
  });

  it("keeps transaction metadata readable and removes the prior mobile ellipsis", () => {
    expect(source).toContain('break-words text-[11px] leading-4 text-[#687E93]');
    expect(source).not.toContain('mt-0.5 truncate text-xs text-slate-500');
  });

  it("uses 44px touch targets for transaction edit and delete controls", () => {
    const history = regionBetween('data-ui="forex-history-workstation"', "{portfolioModalOpen ? (");
    expect(history).toContain('aria-label="Sửa giao dịch ngoại hối"');
    expect(history).toContain('aria-label="Xóa giao dịch ngoại hối"');
    expect(history.split("size-11 items-center justify-center rounded-xl").length - 1).toBe(2);
  });

  it("uses a full-height mobile modal with safe-area-aware header and actions", () => {
    const modal = regionBetween("function Modal({", "function Metric({");
    const formActionsStart = source.indexOf("function FormActions({");
    const formActions = source.slice(formActionsStart);

    expect(modal).toContain("h-dvh");
    expect(modal).not.toContain("h-[92dvh]");
    expect(modal).toContain("env(safe-area-inset-top)");
    expect(formActions).toContain("env(safe-area-inset-bottom)");
  });

  it("preserves correctness-1 recovery and atomic-delete contracts", () => {
    expect(source).toContain("deleteForexAccount");
    expect(source).toContain("withInvestmentDomainLoadTimeout");
    expect(source).toContain("INVESTMENT_DOMAIN_LOAD_TIMEOUT_MS");
    expect(source).toContain('window.addEventListener("online"');
    expect(source).toContain('document.addEventListener("visibilitychange"');
    expect(source).toContain("calculateForexPerformanceSnapshot");
    expect(source).not.toContain('account.status !== "archived"');
  });
});
