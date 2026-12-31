"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarRange, ExternalLink, Link2, MoreHorizontal, Plus, RefreshCw, Settings2, Split, Target, Tags, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CategoryIcon } from "@/src/components/categories/CategoryIcon";
import { WalletBrandLogo } from "@/src/components/wallets/WalletBrandLogo";
import { SaveError } from "@/src/components/ui/SaveError";
import { loadAnnualPlan } from "@/src/lib/annual-planner/annualPlannerStorage";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import {
  amountFor, changePercent, childCategory, countedRows, expenseRows, groupLabel, monthlyTrend, periodRange, PERIODS, previousRange, removeFund,
  removeLink, resetAllocation, summarize, unlinkRecord, type ExpenseDoc, type ExpenseRow, type Fund, type Period, type Range,
} from "@/src/lib/family-care/expenses";
import type { ChildFinance, ChildFinanceData } from "@/src/lib/family-care/useChildFinance";
import type { HealthEntry } from "@/src/lib/family-care/healthLog";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { buildTransactionsHref } from "@/src/lib/navigation/financeNavigation";
import { calculateBudgetSpending, calculateGoalFundingSnapshot, formatVND } from "@/src/services/finance/financeCalculations";
import type { Transaction } from "@/src/types/finance";
import type { RecordCost } from "./costContext";
import { CardTitle, Avatar, CHILD_HEX, CHILD_TONES, DateField, Empty, FIELD, ICON_BUTTON, LINK, PANEL, PRIMARY, SECONDARY, Segmented } from "./shared";

export type ExpenseDialog =
  | { type: "pick"; childId?: string; recordId?: string }
  | { type: "allocate"; txId: string; childId?: string; recordId?: string }
  | { type: "map" }
  | { type: "fund" };
export type OpenExpense = (dialog: ExpenseDialog) => void;

export const transactionHref = (t: Transaction) =>
  buildTransactionsHref({ dateFrom: t.date.slice(0, 10), dateTo: t.date.slice(0, 10), type: "expense", categoryId: t.categoryId, walletId: t.walletId });

export function createExpenseHref(categoryId?: string, childId?: string, recordId?: string) {
  const query = new URLSearchParams({ action: "create", familyReturn: "1" });
  if (categoryId) query.set("familyCategory", categoryId);
  if (childId) query.set("familyChild", childId);
  if (recordId) query.set("familyRecord", recordId);
  return `/transactions?${query}`;
}

const childName = (kids: readonly Child[], id: string) => kids.find(c => c.id === id)?.nickname ?? "Hồ sơ đã xóa";
const compact = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
const MONEY = "break-words font-extrabold tabular-nums";

function Who({ row, kids, detail = false }: { row: ExpenseRow; kids: readonly Child[]; detail?: boolean }) {
  const parts = [...row.shares.map(s => ({ id: s.childId, amount: s.amount })), ...row.shared > 0 ? [{ id: "", amount: row.shared }] : []];
  return <span className="flex min-w-0 flex-wrap gap-1">
    {parts.map(part => {
      const child = kids.find(c => c.id === part.id);
      return <span key={part.id} className={`inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold ${child ? CHILD_TONES[child.color].badge : "bg-slate-100 text-slate-600"}`}>
        <span className="truncate">{part.id ? childName(kids, part.id) : "Chung"}</span>
        {(detail || parts.length > 1) && <span className="tabular-nums">{formatVND(part.amount)}</span>}
      </span>;
    })}
  </span>;
}

function Loading({ finance, data }: { finance: ChildFinance; data: FamilyCareData }) {
  const failed = data.expensesError || finance.error;
  if (!failed) return <div className="grid gap-3" role="status" aria-label="Đang tải chi phí">{[6, 14, 10].map(h => <div key={h} className="animate-pulse rounded-2xl bg-slate-200" style={{ height: `${h}rem` }} />)}</div>;
  return <div className={PANEL + " grid gap-2"}>
    <SaveError message={data.expensesError ?? "Không tải được dữ liệu tài chính. Kiểm tra kết nối rồi thử lại."} />
    <button type="button" className={SECONDARY + " justify-self-start"} onClick={() => { if (data.expensesError) data.reload(); finance.refresh(); }}><RefreshCw size={16} />Thử lại</button>
  </div>;
}

/** One cell of the summary strip; the strip's gap draws the separators. */
function Kpi({ label, value, note, tone = "text-slate-900" }: { label: string; value: string; note?: string; tone?: string }) {
  return <div className="grid min-w-0 flex-1 basis-[9.5rem] content-start gap-0.5 bg-white px-3 py-2" data-kpi={label}>
    <p className="break-words text-xs font-semibold text-slate-500">{label}</p>
    <p className={`${MONEY} text-lg ${tone}`}>{value}</p>
    {note && <p className="break-words text-[11px] text-slate-500">{note}</p>}
  </div>;
}

function Bars({ items }: { items: { key: string; label: ReactNode; amount: number; color?: string }[] }) {
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  if (!total) return <p className="py-4 text-center text-sm text-slate-500">Chưa có chi phí trong kỳ này.</p>;
  return <ul className="grid gap-2">{items.filter(i => i.amount > 0).map(item => {
    const percent = item.amount / total * 100;
    return <li key={item.key} className="grid gap-1">
      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-sm">
        <span className="min-w-0 break-words font-semibold text-slate-700">{item.label}</span>
        <span className="tabular-nums text-slate-900"><b>{formatVND(item.amount)}</b> <span className="text-xs text-slate-500">{percent < 1 ? "<1" : Math.round(percent)}%</span></span>
      </span>
      <span className="h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${percent}%`, background: item.color ?? "#3b82f6" }} /></span>
    </li>;
  })}</ul>;
}

/* ---------- budgets ---------- */
export type BudgetRow = { categoryId: string; name: string; limit: number; spent: number; childPart: number; remaining: number; percent: number; over: boolean; near: boolean };
/** Budgets of the child category (of the mapped categories while none is chosen),
 * with the finance pages' own spend calculation. */
export function childBudgets(doc: ExpenseDoc, scope: string, data: ChildFinanceData, rows: readonly ExpenseRow[], months: readonly string[]): BudgetRow[] {
  const root = childCategory(doc, scope, data.categories);
  return (root ? [root] : doc.categories.filter(c => c.scope === scope)).flatMap(({ id }) => {
    const category = data.categories.find(c => c.id === id);
    const budgets = data.budgets.filter(b => b.categoryId === id && months.includes(b.month));
    if (!category || !budgets.length) return [];
    const readings = budgets.map(budget => calculateBudgetSpending({ budget, transactions: data.transactions, categories: data.categories }));
    const limit = readings.reduce((s, r) => s + r.limit, 0), spent = readings.reduce((s, r) => s + r.spent, 0);
    const childPart = rows.filter(r => r.status === "ok" && r.tx!.categoryId === id && budgets.some(b => r.tx!.date.startsWith(b.month))).reduce((s, r) => s + r.link.portion, 0);
    const near = readings.length === 1 && (readings[0].status === "near" || readings[0].status === "at-limit");
    return [{ categoryId: id, name: category.name, limit, spent, childPart, remaining: limit - spent, percent: limit > 0 ? Math.round(spent / limit * 100) : 0, over: spent > limit, near }];
  });
}

const BUDGET_PERIODS = [["month", "Tháng"], ["year", "Năm"]] as const;

function Budgets({ doc, scope, data, rows, to }: { doc: ExpenseDoc; scope: string; data: ChildFinanceData; rows: ExpenseRow[]; to: string }) {
  const [yearly, setYearly] = useState(false);
  const year = to.slice(0, 4);
  const months = yearly ? Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`) : [to.slice(0, 7)];
  const list = childBudgets(doc, scope, data, rows, months);
  const root = childCategory(doc, scope, data.categories);
  return <section className={PANEL + " grid content-start gap-2"} data-child-budgets>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-bold text-slate-900">Ngân sách · {yearly ? `năm ${year}` : `tháng ${Number(to.slice(5, 7))}/${year}`}</h3>
      <Segmented label="Kỳ ngân sách" options={BUDGET_PERIODS} value={yearly ? "year" : "month"} onChange={v => setYearly(v === "year")} />
    </div>
    {list.length > 0 && <p className="text-right text-[11px] font-semibold text-slate-500">Thực chi / Ngân sách</p>}
    {!list.length ? <p className="py-2 text-sm text-slate-500">{root ? `Chưa có ngân sách cho danh mục ${root.name} trong kỳ này.` : "Chưa có ngân sách cho danh mục nào của con."}</p> : <ul className="grid gap-3">
      {list.map(b => <li key={b.categoryId} className="grid gap-1" data-budget={b.name}>
        <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-sm">
          <span className="min-w-0 break-words font-semibold text-slate-700">{b.name}</span>
          <span className="tabular-nums text-slate-900"><b>{formatVND(b.spent)}</b> / {formatVND(b.limit)}</span>
        </span>
        <span className="h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true"><span className={`block h-full rounded-full ${b.over ? "bg-rose-500" : b.near ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, b.percent)}%` }} /></span>
        <span className="flex flex-wrap justify-between gap-x-2 text-xs">
          <span className={b.over ? "font-bold text-rose-700" : "text-slate-600"}>{b.over ? `Vượt ngân sách ${formatVND(-b.remaining)}` : `Còn lại ${formatVND(b.remaining)}`} · {b.percent}%</span>
          {b.spent !== b.childPart && <span className="text-slate-500">Trong đó đã gắn cho con: {formatVND(b.childPart)}</span>}
        </span>
      </li>)}
    </ul>}
    <p className="text-xs text-slate-500">Hạn mức và số đã chi lấy từ trang Ngân sách.</p>
    <div className="flex flex-wrap gap-2">
      <Link className={LINK} href="/budgets?action=create"><Plus size={16} />Thêm ngân sách</Link>
    </div>
  </section>;
}

/* ---------- savings, goals and planner ---------- */
export function fundView(fund: Fund, data: ChildFinanceData) {
  if (fund.kind === "goal") {
    const goal = data.goals.find(g => g.id === fund.id);
    if (!goal) return null;
    return { name: goal.name, current: calculateGoalFundingSnapshot({ goal, transactions: data.transactions, savings: data.savings }).effectiveCurrentAmount, target: goal.targetAmount, href: "/goals" };
  }
  const saving = data.savings.find(s => s.id === fund.id);
  return saving ? { name: saving.name, current: saving.balance, target: saving.targetAmount ?? 0, href: "/savings" } : null;
}

export function FundList({ funds, data, kids, onRemove }: { funds: Fund[]; data: ChildFinanceData; kids: readonly Child[]; onRemove?: (fund: Fund) => void }) {
  return <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">{funds.map(fund => {
    const view = fundView(fund, data);
    const percent = view && view.target > 0 ? Math.min(100, Math.floor(view.current / view.target * 100)) : null;
    return <li key={fund.kind + fund.id} className="grid content-start gap-1 border-t border-slate-100 pt-2" data-fund={view?.name ?? "gone"}>
      <span className="text-xs font-semibold text-slate-500">{fund.childId ? childName(kids, fund.childId) : "Quỹ chung"} · {fund.kind === "goal" ? "Mục tiêu" : "Tiết kiệm"}</span>
      <span className="break-words text-sm font-bold text-slate-900">{view?.name ?? "Nguồn đã xóa hoặc không còn quyền xem"}</span>
      {view && <>
        <span className="text-sm tabular-nums text-slate-700"><b>{formatVND(view.current)}</b>{view.target > 0 && ` / ${formatVND(view.target)}`}</span>
        {percent !== null && <><span className="h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true"><span className="block h-full rounded-full bg-blue-500" style={{ width: `${percent}%` }} /></span>
          <span className="text-xs text-slate-500">{percent}%</span></>}
      </>}
      <span className="flex flex-wrap gap-2">
        {view && <Link className={LINK} href={view.href}><ExternalLink size={15} />Mở</Link>}
        {onRemove && <button type="button" className={LINK} onClick={() => onRemove(fund)}>Bỏ liên kết</button>}
      </span>
    </li>;
  })}</ul>;
}

/** Which of these sources already feed a KPI of this year's Annual Planner. Read only. */
function PlannerLinks({ userId, scope, year, doc, data }: { userId: string; scope: string; year: number; doc: ExpenseDoc; data: ChildFinanceData }) {
  const [plan, setPlan] = useState<{ year: number; names: { sheet: string; source: string; refId: string }[] } | null>(null);
  useEffect(() => {
    let active = true;
    loadAnnualPlan(userId, year).then(({ document }) => {
      if (active) setPlan({ year, names: document.sheets.flatMap(s => s.metricLink && s.metricLink.scope === scope ? [{ sheet: s.name, source: s.metricLink.source, refId: s.metricLink.refId }] : []) });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [userId, scope, year]);
  const funds = doc.funds.filter(f => f.scope === scope), root = childCategory(doc, scope, data.categories);
  const mapped = [...doc.categories.filter(c => c.scope === scope), ...root ? [root] : []];
  const linked = (plan?.year === year ? plan.names : []).filter(k =>
    funds.some(f => (f.kind === "goal" ? "goal" : "savings") === k.source && f.id === k.refId) || (k.source === "expense" && mapped.some(c => c.id === k.refId)));
  const source = (k: typeof linked[number]) => k.source === "goal" ? data.goals.find(g => g.id === k.refId)?.name
    : k.source === "savings" ? data.savings.find(s => s.id === k.refId)?.name : data.categories.find(c => c.id === k.refId)?.name;
  return <div className="grid gap-1.5 text-sm" data-planner-links>
    {linked.map(k => <p key={k.sheet + k.source + k.refId} className="break-words text-slate-700">KPI {year} <b>{k.sheet}</b> đang theo dõi {source(k) ?? "nguồn liên kết"}.</p>)}
    <p className="text-xs text-slate-500">Gắn quỹ hoặc danh mục chi của con làm KPI tài chính ngay trong Kế hoạch năm. Ở đây không tạo mục tiêu hay công việc.</p>
    <Link className={LINK + " justify-self-start"} href="/annual-planner"><CalendarRange size={16} />Mở Kế hoạch năm</Link>
  </div>;
}

/* ---------- transaction list ---------- */
function RowMenu({ row, data, scope, open }: { row: ExpenseRow; data: FamilyCareData; scope: string; open: OpenExpense }) {
  return <details className="relative shrink-0" onClick={e => { if ((e.target as HTMLElement).closest("a,button")) e.currentTarget.open = false; }}>
    <summary className={ICON_BUTTON + " list-none [&::-webkit-details-marker]:hidden"} aria-label="Thao tác khác"><MoreHorizontal size={18} /></summary>
    <div className="absolute right-0 z-20 grid w-52 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg">
      {row.tx && <button type="button" className={SECONDARY} onClick={() => open({ type: "allocate", txId: row.link.txId })}>{row.saved ? "Sửa phân bổ" : "Phân bổ chi phí"}</button>}
      {row.tx && <Link className={SECONDARY} href={transactionHref(row.tx)}>Mở giao dịch gốc</Link>}
      {row.saved && row.link.mode !== "shared" && <button type="button" className={SECONDARY} disabled={data.saving} onClick={() => void data.updateExpenses(d => resetAllocation(d, scope, row.link.txId))}>Đặt về chi phí chung</button>}
    </div>
  </details>;
}

function Transactions({ rows, range, childId, finance, data, kids, open }: {
  rows: ExpenseRow[]; range: Range; childId: string; finance: ChildFinanceData; data: FamilyCareData; kids: Child[]; open: OpenExpense;
}) {
  const [categoryId, setCategory] = useState("");
  const [walletId, setWallet] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const base = countedRows(rows, range, childId);
  const needle = query.trim().toLocaleLowerCase("vi");
  const list = base.filter(r => (!categoryId || r.tx.categoryId === categoryId) && (!walletId || r.tx.walletId === walletId) &&
    (!needle || [r.tx.note, finance.categories.find(c => c.id === r.tx.categoryId)?.name ?? ""].join(" ").toLocaleLowerCase("vi").includes(needle)))
    .sort((a, b) => b.tx.date.localeCompare(a.tx.date) || a.tx.id.localeCompare(b.tx.id));
  const category = (id: string) => finance.categories.find(c => c.id === id);
  const wallet = (id: string) => finance.wallets.find(w => w.id === id);
  const options = (ids: string[], name: (id: string) => string | undefined) => [...new Set(ids)].map(id => <option key={id} value={id}>{name(id) ?? "Đã xóa"}</option>);
  const scope = rows[0]?.link.scope ?? "";
  const amount = (row: ExpenseRow) => <>
    <span className={`${MONEY} block text-slate-900`}>{formatVND(amountFor(row, childId))}</span>
    {row.tx && amountFor(row, childId) !== row.tx.amount && <span className="block text-[11px] text-slate-500">trên {formatVND(row.tx.amount)}</span>}
    {row.refunded > 0 && <span className="block text-[11px] font-semibold text-emerald-700">Hoàn {formatVND(row.refunded)}</span>}
  </>;

  return <section className={PANEL + " grid gap-2"} data-expense-list>
    <h3 className="text-sm font-bold text-slate-900">Giao dịch của con ({list.length})</h3>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_14rem_14rem]">
      <input className={FIELD + " col-span-2 lg:col-span-1"} type="search" aria-label="Tìm giao dịch" placeholder="Tìm mô tả hoặc danh mục" value={query} onChange={e => setQuery(e.target.value)} />
      {(categoryId || new Set(base.map(r => r.tx.categoryId)).size > 1) && <select className={FIELD} aria-label="Lọc theo danh mục" value={categoryId} onChange={e => setCategory(e.target.value)}><option value="">Mọi danh mục</option>{options(base.map(r => r.tx.categoryId), id => category(id)?.name)}</select>}
      <select className={FIELD} aria-label="Lọc theo ví" value={walletId} onChange={e => setWallet(e.target.value)}><option value="">Mọi ví</option>{options(base.map(r => r.tx.walletId), id => wallet(id)?.name)}</select>
    </div>
    {!list.length ? <Empty title="Chưa có giao dịch phù hợp"><p className="text-sm text-slate-500">Đổi kỳ hoặc bộ lọc, hoặc thêm khoản chi mới.</p></Empty> : <>
      <table className="hidden w-full table-fixed text-left text-sm md:table">
        <thead><tr className="border-b border-slate-200 text-xs text-slate-500">
          <th className="w-24 py-2 font-semibold">Ngày</th><th className="py-2 font-semibold">Mô tả</th><th className="w-40 py-2 font-semibold">Ví</th><th className="w-[30%] py-2 font-semibold">Phân bổ</th><th className="w-36 py-2 text-right font-semibold">Số tiền</th><th className="w-12" />
        </tr></thead>
        <tbody>{list.slice(0, limit).map(row => <tr key={row.link.txId} className="border-b border-slate-100 align-middle" data-expense-row={row.tx.note}>
          <td className="py-2 tabular-nums text-slate-600">{fullDate(row.tx.date.slice(0, 10))}</td>
          <td className="py-2 pr-2"><span className="flex min-w-0 items-center gap-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><CategoryIcon category={category(row.tx.categoryId)} size="inline" /></span>
            <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{row.tx.note}</span><span className="block truncate text-xs text-slate-500">{category(row.tx.categoryId)?.name ?? "Danh mục"} · {groupLabel(row.group)}</span></span>
          </span></td>
          <td className="py-2 pr-2"><span className="flex min-w-0 items-center gap-1.5"><WalletBrandLogo wallet={wallet(row.tx.walletId)} size="xs" /><span className="truncate text-slate-700">{wallet(row.tx.walletId)?.name ?? "Ví đã xóa"}</span></span></td>
          <td className="py-2 pr-2"><Who row={row} kids={kids} /></td>
          <td className="py-2 text-right">{amount(row)}</td>
          <td className="py-2 text-right"><RowMenu row={row} data={data} scope={scope} open={open} /></td>
        </tr>)}</tbody>
      </table>
      <ul className="grid divide-y divide-slate-100 md:hidden">{list.slice(0, limit).map(row => <li key={row.link.txId} className="grid gap-1.5 py-2.5" data-expense-card={row.tx.note}>
        <div className="flex min-w-0 items-start gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><CategoryIcon category={category(row.tx.categoryId)} size="inline" /></span>
          <span className="min-w-0 flex-1"><span className="block break-words text-sm font-bold text-slate-900">{row.tx.note}</span><span className="block break-words text-xs text-slate-500">{category(row.tx.categoryId)?.name ?? "Danh mục"}</span></span>
          <span className="shrink-0 text-right text-sm">{amount(row)}</span>
        </div>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="grid min-w-0 gap-1"><Who row={row} kids={kids} />
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500"><WalletBrandLogo wallet={wallet(row.tx.walletId)} size="inline" /><span className="truncate">{wallet(row.tx.walletId)?.name ?? "Ví đã xóa"} · {shortDate(row.tx.date.slice(0, 10))}</span></span></span>
          <RowMenu row={row} data={data} scope={scope} open={open} />
        </div>
      </li>)}</ul>
      {list.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 40)}>Xem thêm ({list.length - limit})</button>}
    </>}
  </section>;
}

const REVIEW: Record<string, string> = {
  changed: "Số tiền giao dịch đã đổi sau khi phân bổ",
  missing: "Giao dịch đã xóa hoặc không còn quyền xem",
  ineligible: "Giao dịch không còn là khoản chi tiêu",
  outside: "Ngoài danh mục của con",
};
const reviewNote = (row: ExpenseRow) => row.status !== "ok" ? `${REVIEW[row.status]} (chưa tính vào tổng)`
  : row.stale ? "Số tiền đã đổi sau khi phân bổ, đang tính theo số mới" : "Khoản hoàn tiền không còn khớp";

export type ExpenseFilter = { period: Period; custom: Range; childId: string };

export function ExpenseTab({ userId, data, finance, kids, images, today, filter, onFilter, open }: {
  userId: string; data: FamilyCareData; finance: ChildFinance; kids: Child[]; images: Record<string, string>; today: string;
  filter: ExpenseFilter; onFilter: (next: ExpenseFilter) => void; open: OpenExpense;
}) {
  const [compare, setCompare] = useState(false);
  const { data: money, scope } = finance;
  const doc = data.expenses;
  if (!doc || !money || !scope) return <Loading finance={finance} data={data} />;

  const rows = expenseRows(doc, scope, money.transactions, money.categories);
  const root = childCategory(doc, scope, money.categories);
  const { childId } = filter;
  const range = periodRange(filter.period, today, filter.custom);
  const summary = summarize(rows, range, childId);
  const before = summarize(rows, previousRange(filter.period, range, today), childId);
  const change = changePercent(summary.total, before.total);
  const review = rows.filter(r => r.status !== "ok" || r.stale || r.refundBroken);
  const elsewhere = doc.links.some(l => l.scope !== scope);
  const budgetMonth = childBudgets(doc, scope, money, rows, [range.to.slice(0, 7)]);
  const trend = monthlyTrend(rows, range.to < today ? range.to : today, childId);
  const funds = doc.funds.filter(f => f.scope === scope && (!childId || f.childId === (childId === "shared" ? "" : childId)));
  const active = kids.filter(c => !c.archived || summary.perChild[c.id]);
  const hasSpending = summary.total > 0 || trend.some(t => t.current || t.previous);

  return <div className="grid min-w-0 gap-3" data-expenses>
    <div className="grid gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <Segmented label="Kỳ thống kê" options={PERIODS} value={filter.period} onChange={period => onFilter({ ...filter, period })} />
        <Segmented label="Chi phí của" options={[["", "Tất cả các bé"], ...active.map(c => [c.id, c.nickname] as const), ["shared", "Chi phí chung"]]} value={childId} onChange={id => onFilter({ ...filter, childId: id })} />
      </div>
      {filter.period === "custom" && <div className="grid max-w-md grid-cols-1 gap-2 min-[460px]:grid-cols-2">
        <DateField id="expense-from" label="Từ ngày" value={filter.custom.from} onChange={v => { if (v) onFilter({ ...filter, custom: { ...filter.custom, from: v } }); }} onValid={() => undefined} />
        <DateField id="expense-to" label="Đến ngày" value={filter.custom.to} onChange={v => { if (v) onFilter({ ...filter, custom: { ...filter.custom, to: v } }); }} onValid={() => undefined} />
      </div>}
      <div className="grid grid-cols-2 gap-1 sm:flex sm:flex-wrap sm:items-center">
        <Link className={PRIMARY} href={createExpenseHref(root?.id, childId && childId !== "shared" ? childId : undefined)}><Plus size={16} />Thêm khoản chi</Link>
        <button type="button" className={SECONDARY} onClick={() => open({ type: "pick" })}><Split size={16} />Phân bổ chi phí</button>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 text-xs text-slate-500">
          {root && <span className="flex min-w-0 items-center gap-1.5" data-source><CategoryIcon category={root} size="inline" /><span className="min-w-0 break-words">Tự đồng bộ từ danh mục {root.name}</span></span>}
          <span data-range>{fullDate(range.from)} – {fullDate(range.to)}</span>
        </p>
        <button type="button" className={ICON_BUTTON} aria-label="Cài đặt danh mục" title="Cài đặt danh mục" onClick={() => open({ type: "map" })}><Settings2 size={18} /></button>
      </div>
    </div>
    {!root && <section className="grid justify-items-start gap-2 rounded-2xl border border-blue-200 bg-blue-50 p-3" data-choose-category>
      <p className="text-sm text-slate-700">Chọn danh mục chi dành cho con để mọi giao dịch trong danh mục đó tự hiện ở đây. Chỉ cần chọn một lần.</p>
      <button type="button" className={SECONDARY} onClick={() => open({ type: "map" })}><Tags size={16} />Chọn danh mục</button>
    </section>}
    {finance.error && <SaveError message="Chưa đồng bộ được dữ liệu mới nhất. Số liệu có thể đã cũ." />}
    {elsewhere && <p className="text-xs text-slate-500">Một số liên kết thuộc không gian tài chính khác nên không hiển thị ở đây.</p>}

    <div className="flex min-w-0 flex-wrap gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200" data-kpis>
      <Kpi label="Tổng chi phí" value={formatVND(summary.total)} note={summary.refunded > 0 ? `Đã hoàn ${formatVND(summary.refunded)} · ròng ${formatVND(summary.net)}` : `${summary.count} giao dịch`} />
      {active.filter(c => !childId || c.id === childId).map(c => <Kpi key={c.id} label={c.nickname} value={formatVND(summary.perChild[c.id] ?? 0)} />)}
      {(!childId || childId === "shared") && <Kpi label="Chi phí chung" value={formatVND(summary.shared)} />}
      <Kpi label="So với kỳ trước" value={change === null ? "—" : `${change > 0 ? "+" : ""}${change}%`} note={change === null ? "Chưa có dữ liệu kỳ trước" : `Kỳ trước ${formatVND(before.total)}`} />
      {budgetMonth.length > 0 && !childId && (() => {
        const left = budgetMonth.reduce((s, b) => s + b.remaining, 0);
        return <Kpi label="Ngân sách còn lại" value={formatVND(left)} tone={left < 0 ? "text-rose-700" : "text-slate-900"} note={`Tháng ${Number(range.to.slice(5, 7))} · ${budgetMonth.length} danh mục`} />;
      })()}
    </div>

    {review.length > 0 && <section className="grid gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3" data-review>
      <h3 className="flex items-center gap-2 text-sm font-bold text-amber-800"><AlertTriangle size={16} />Cần đối soát ({review.length})</h3>
      <ul className="grid max-h-72 gap-2 overflow-y-auto">{review.map(row => <li key={row.link.txId} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm text-amber-800">
        <span className="min-w-0 break-words">{row.tx ? `${row.tx.note} · ${formatVND(row.tx.amount)}: ` : ""}{reviewNote(row)}</span>
        <span className="flex gap-2">
          {row.tx && row.status === "outside" && <Link className={SECONDARY} href={transactionHref(row.tx)}>Mở giao dịch</Link>}
          {row.tx && row.status !== "ineligible" && row.status !== "outside" && <button type="button" className={SECONDARY} onClick={() => open({ type: "allocate", txId: row.link.txId })}>Phân bổ lại</button>}
          {row.status !== "ok" && <button type="button" className={SECONDARY} disabled={data.saving} onClick={() => void data.updateExpenses(d => removeLink(d, scope, row.link.txId))}>Bỏ liên kết</button>}
        </span>
      </li>)}</ul>
    </section>}
    <div className={`grid min-w-0 gap-3 ${hasSpending ? "lg:grid-cols-2" : ""}`}>
      {!hasSpending ? <Empty title="Chưa có khoản chi cho con"><p className="text-sm text-slate-500">Thêm khoản chi để xem biểu đồ.</p></Empty> : <>
      <section className={PANEL + " grid content-start gap-2"} data-trend>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-slate-900">Chi phí theo tháng</h3>
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={compare} onChange={e => setCompare(e.target.checked)} />So với năm trước</label></div>
        {!trend.some(t => t.current || (compare && t.previous)) ? <p className="py-6 text-center text-sm text-slate-500">Chưa có chi phí trong 12 tháng này.</p> : <div className="h-52 min-w-0 text-slate-500">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={trend} accessibilityLayer margin={{ top: 8, right: 4, bottom: 0, left: -8 }} barGap={2}>
              <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.15} />
              <XAxis dataKey="month" tickFormatter={m => `T${Number(String(m).slice(5))}`} tick={{ fontSize: 11, fill: "currentColor" }} tickLine={false} axisLine={false} minTickGap={4} />
              <YAxis tickFormatter={v => compact.format(Number(v))} tick={{ fontSize: 11, fill: "currentColor" }} tickLine={false} axisLine={false} width={56} />
              <Tooltip labelFormatter={m => `Tháng ${Number(String(m).slice(5))}/${String(m).slice(0, 4)}`} formatter={v => formatVND(Number(v))} contentStyle={{ borderRadius: 12, fontSize: 12, color: "#0f172a" }} />
              {compare && <Legend wrapperStyle={{ fontSize: 12 }} />}
              {compare && <Bar dataKey="previous" name="Năm trước" fill="#94a3b8" radius={[4, 4, 0, 0]} isAnimationActive={false} />}
              <Bar dataKey="current" name="Chi phí" fill="#3b82f6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>}
      </section>
      <section className={PANEL + " grid content-start gap-2"} data-by-group>
        <h3 className="text-sm font-bold text-slate-900">Theo nhóm chi</h3>
        <Bars items={Object.entries(summary.perGroup).sort((a, b) => b[1] - a[1]).map(([key, amount]) => ({ key, label: groupLabel(key), amount }))} />
      </section>
      <section className={PANEL + " grid content-start gap-2"} data-by-child>
        <h3 className="text-sm font-bold text-slate-900">Phân bổ theo bé</h3>
        <Bars items={[
          ...Object.entries(summary.perChild).map(([id, amount]) => {
            const child = kids.find(c => c.id === id);
            return { key: id, amount, color: child ? CHILD_HEX[child.color] : "#64748b",
              label: <span className="inline-flex items-center gap-1.5">{child && <Avatar child={child} images={images} size="size-5" />}{childName(kids, id)}</span> };
          }),
          ...(!childId || childId === "shared") ? [{ key: "shared", label: "Chung, chưa phân bổ", amount: summary.shared, color: "#94a3b8" }] : [],
        ]} />
      </section>
      </>}
      <Budgets doc={doc} scope={scope} data={money} rows={rows} to={range.to} />
    </div>

    <section className={PANEL + " grid gap-2"} data-funds>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Target size={16} />Quỹ và mục tiêu cho con</h3>
        <button type="button" className={LINK} onClick={() => open({ type: "fund" })}><Link2 size={16} />Gắn quỹ</button></div>
      {!funds.length ? <p className="text-sm text-slate-500">Gắn khoản tiết kiệm hoặc mục tiêu đã có, ví dụ quỹ giáo dục hay quỹ khám sức khỏe.</p>
        : <FundList funds={funds} data={money} kids={kids} onRemove={f => void data.updateExpenses(d => removeFund(d, scope, f.kind, f.id))} />}
      <PlannerLinks userId={userId} scope={scope} year={Number(today.slice(0, 4))} doc={doc} data={money} />
    </section>

    {rows.length > 0 && <Transactions rows={rows} range={range} childId={childId} finance={money} data={data} kids={kids} open={open} />}
  </div>;
}

/* ---------- today and profile ---------- */
export function TodayExpenses({ data, finance, kids, today, onMore }: { data: FamilyCareData; finance: ChildFinance; kids: Child[]; today: string; onMore: () => void }) {
  const doc = data.expenses, money = finance.data, scope = finance.scope;
  const range = periodRange("month", today, { from: today, to: today });
  const summary = doc && money && scope ? summarize(expenseRows(doc, scope, money.transactions, money.categories), range) : null;
  return <section className={PANEL + " grid gap-1 py-1.5! sm:py-2!"} data-today-expenses>
    <CardTitle icon={Wallet} title="Chi phí tháng này">
      <button type="button" className={LINK + " -mr-2"} aria-label="Xem tất cả chi phí" onClick={onMore}>Xem tất cả</button>
    </CardTitle>
    {!summary ? <p className="text-sm text-slate-500">{data.expensesError || finance.error ? "Không tải được chi phí." : "Đang tải…"}</p>
      : !summary.total ? <p className="text-sm text-slate-500">Chưa có khoản chi cho con trong tháng này.</p>
        : <dl className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {[["Tổng", summary.total], ...kids.map(c => [c.nickname, summary.perChild[c.id] ?? 0] as const), ["Chung", summary.shared]].map(([label, value]) =>
            <div key={label} className="min-w-0 flex-1 basis-[6.25rem] first:basis-full first:[&>dd]:text-xl"><dt className="text-xs font-semibold text-slate-500">{label}</dt><dd className={`${MONEY} text-sm text-slate-900`}>{formatVND(Number(value))}</dd></div>)}
        </dl>}
  </section>;
}

export function ProfileExpenses({ child, data, finance, today, onOpen }: { child: Child; data: FamilyCareData; finance: ChildFinance; today: string; onOpen: (childId: string) => void }) {
  const doc = data.expenses, money = finance.data, scope = finance.scope;
  if (!doc || !money || !scope) return null;
  const rows = expenseRows(doc, scope, money.transactions, money.categories);
  const month = summarize(rows, periodRange("month", today, { from: today, to: today }), child.id).total;
  const year = summarize(rows, periodRange("year", today, { from: today, to: today }), child.id).total;
  const funds = doc.funds.filter(f => f.scope === scope && (f.childId === child.id || !f.childId));
  return <div className="grid gap-1.5 border-t border-slate-100 pt-2" data-profile-expenses>
    <h4 className="text-xs font-bold text-slate-500">Chi phí và quỹ</h4>
    <p className="text-sm text-slate-700">Tháng này <b className="tabular-nums text-slate-900">{formatVND(month)}</b> · Năm nay <b className="tabular-nums text-slate-900">{formatVND(year)}</b></p>
    {funds.map(fund => {
      const view = fundView(fund, money);
      return view && <p key={fund.kind + fund.id} className="break-words text-xs text-slate-600">{view.name}: {formatVND(view.current)}{view.target > 0 && ` / ${formatVND(view.target)}`}{!fund.childId && " (chung)"}</p>;
    })}
    <button type="button" className={LINK + " -ml-2 justify-self-start"} onClick={() => onOpen(child.id)}>Xem chi phí của {child.nickname}</button>
  </div>;
}

/* ---------- health records ---------- */
const COSTED = new Set(["vaccine", "visit", "medication"]);
export function recordCost(data: FamilyCareData, finance: ChildFinance, open: (dialog: ExpenseDialog, closeForm: () => void) => void): RecordCost {
  const doc = data.expenses, money = finance.data, scope = finance.scope;
  const linkOf = (id: string) => doc?.links.find(l => l.scope === scope && l.records.includes(id));
  const actual = (entry: HealthEntry) => {
    const link = linkOf(entry.id);
    if (!link || !money) return null;
    const tx = money.transactions.find(t => t.id === link.txId);
    const row = expenseRows(doc!, scope!, money.transactions, money.categories).find(r => r.link.txId === link.txId)!;
    return { link: row.link, tx, ok: row.status === "ok" || row.status === "outside", outside: row.status === "outside", wallet: money.wallets.find(w => w.id === tx?.walletId) };
  };
  const noted = (entry: HealthEntry) => !("cost" in entry) || !entry.cost ? null
    : entry.kind === "vaccine" && !entry.doneDate ? `Chi phí dự kiến ${formatVND(entry.cost)}` : `Ghi tay ${formatVND(entry.cost)} · chưa tính vào chi phí`;
  return {
    badge(entry) {
      if (!COSTED.has(entry.kind)) return null;
      if (linkOf(entry.id)) {
        const found = actual(entry);
        const shared = (found?.link.records.length ?? 0) > 1 ? ` · hóa đơn chung ${found!.link.records.length} hồ sơ` : "";
        return <span className={`text-xs font-bold ${found && !found.ok ? "text-amber-700" : "text-emerald-700"}`} data-record-cost="linked">
          {!found ? "Đã liên kết giao dịch" : !found.ok ? "Giao dịch cần đối soát" : `Thực chi ${formatVND(found.link.portion)}${found.wallet ? " · " + found.wallet.name : ""}${shared}${found.outside ? " · ngoài danh mục của con" : ""}`}</span>;
      }
      const text = noted(entry);
      return text && <span className="text-xs font-semibold text-slate-500" data-record-cost="noted">{text}</span>;
    },
    panel(entry, onClose) {
      const found = actual(entry);
      const childId = entry.childId;
      return <fieldset className="grid min-w-0 gap-2 rounded-2xl border border-slate-200 p-3" data-record-panel>
        <legend className="px-1 text-sm font-semibold text-slate-700">Giao dịch thanh toán</legend>
        {linkOf(entry.id) ? <>
          <p className="break-words text-sm text-slate-700">{found?.tx ? `${found.tx.note} · ${formatVND(found.tx.amount)}${found.wallet ? " · " + found.wallet.name : ""} · ${fullDate(found.tx.date.slice(0, 10))}` : found ? "Giao dịch đã xóa hoặc không còn quyền xem." : "Đang tải giao dịch…"}</p>
          <div className="flex flex-wrap gap-2">
            {found?.tx && <Link className={SECONDARY} href={transactionHref(found.tx)}>Mở giao dịch</Link>}
            <button type="button" className={SECONDARY} disabled={data.saving} onClick={() => void data.updateExpenses(d => unlinkRecord(d, scope!, entry.id))}>Bỏ liên kết</button>
          </div>
        </> : <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={SECONDARY} onClick={() => open({ type: "pick", childId, recordId: entry.id }, onClose)}><Link2 size={16} />Chọn giao dịch có sẵn</button>
            <Link className={SECONDARY} href={createExpenseHref(doc && money && scope ? childCategory(doc, scope, money.categories)?.id : undefined, childId, entry.id)}><Plus size={16} />Tạo khoản chi</Link>
          </div>
          <p className="text-xs text-slate-500">Hãy bấm Lưu trước nếu bạn vừa sửa hồ sơ này. Xóa hoặc sửa hồ sơ không làm thay đổi giao dịch.</p>
        </>}
      </fieldset>;
    },
  };
}
