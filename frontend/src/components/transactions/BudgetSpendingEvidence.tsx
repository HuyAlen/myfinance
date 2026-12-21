"use client";

import { CategoryLabel } from "@/src/components/categories/CategoryIcon";
import { WalletIdentity, type WalletLogoIdentity } from "@/src/components/wallets/WalletBrandLogo";
import { useState } from "react";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { formatISODateForDisplay, type DateDisplayFormat } from "@/src/lib/date/dateDisplay";
import type { Transaction } from "@/src/types/finance";

export function BudgetSpendingEvidence({ categoryName, months, rangeLabel, ready, error, rows, total, walletNames, walletsById, dateFormat, onExit, onBack }: {
  categoryName: string;
  months: string[];
  rangeLabel: string;
  ready: boolean;
  error: boolean;
  rows: Transaction[];
  total: number;
  walletNames: Map<string, string>;
  walletsById?: ReadonlyMap<string, WalletLogoIdentity>;
  dateFormat: DateDisplayFormat;
  onExit: () => void;
  onBack: () => void;
}) {
  const [visible, setVisible] = useState(50);
  return (
    <section data-budget-spending-evidence="true" className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-blue-600">Đối chiếu ngân sách · chỉ xem</p>
          <h1 className="mt-1 break-words text-xl font-black text-slate-900"><CategoryLabel category={{ name: categoryName, type: "expense" }} wrap /></h1>
          <p className="mt-1 text-xs text-slate-500">{rangeLabel} · {months.length} tháng có hạn mức từ liên kết</p>
        </div>
        <button type="button" onClick={onBack} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-600">Về ngân sách</button>
      </div>
      <div className="rounded-2xl bg-blue-50 p-4">
        <p className="text-xs font-bold text-slate-600">Đã sử dụng theo các tháng trên</p>
        <p className="mt-1 min-w-0 [overflow-wrap:anywhere] text-2xl font-black tabular-nums text-blue-700">{ready ? formatVND(total) : "—"}</p>
        <p role={error ? "alert" : "status"} className="mt-2 text-xs text-slate-600">{ready ? rows.length + " giao dịch được tính vào hạn mức" : error ? "Không thể xác minh giao dịch hoặc danh mục. Vui lòng tải lại." : "Đang tải dữ liệu theo kỳ…"}</p>
      </div>
      <details className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-600">
        <summary className="cursor-pointer py-1 font-semibold text-slate-700">Các tháng được đối chiếu ({months.length})</summary>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {months.map(month => <span key={month} className="rounded-md bg-slate-100 px-2 py-1 tabular-nums">{month.slice(5, 7)}/{month.slice(0, 4)}</span>)}
        </div>
      </details>
      <p className="text-xs leading-5 text-slate-500">Chỉ gồm giao dịch đúng danh mục, loại và tháng được tính ngân sách. Không áp dụng bộ lọc tìm kiếm, ví hoặc số tiền của sổ giao dịch. Nếu kế hoạch thay đổi, mở lại từ trang Ngân sách.</p>
      {ready && rows.length === 0 && <p className="py-4 text-center text-sm text-slate-500">Chưa có giao dịch sử dụng hạn mức.</p>}
      {ready && rows.slice(0, visible).map(row => (
        <div key={row.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-start gap-3 border-b border-slate-100 pb-3 text-sm">
          <div className="min-w-0">
            <p className="break-words font-bold text-slate-800">{row.note || categoryName}</p>
            <p className="mt-1 text-xs text-slate-500">{formatISODateForDisplay(row.date.slice(0, 10), dateFormat)} · <WalletIdentity wallet={walletsById?.get(row.walletId)} label={walletNames.get(row.walletId) ?? "Ví không xác định"} /></p>
          </div>
          <p className="min-w-0 max-w-[45vw] text-right [overflow-wrap:anywhere] font-bold tabular-nums text-slate-800 sm:max-w-48">{formatVND(row.amount)}</p>
        </div>
      ))}
      {ready && visible < rows.length && <button type="button" onClick={() => setVisible(value => value + 50)} className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm font-bold text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500">Xem thêm ({Math.min(visible, rows.length)}/{rows.length})</button>}
      <button type="button" onClick={onExit} className="min-h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-bold text-white sm:w-auto">Mở sổ giao dịch</button>
    </section>
  );
}
