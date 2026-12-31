/** Family Care P6: which real transactions belong to the children, and how one
 * amount is shared between them. Only links and allocations are stored; money
 * always comes from the finance transaction itself. */
import { isRealExpenseTransaction } from "@/src/services/finance/financeCalculations";
import type { Category, Transaction } from "@/src/types/finance";
import { addDays, addMonths, isId } from "./familyCare";

export const GROUPS = [
  ["milk", "Sữa và dinh dưỡng"], ["food", "Thực phẩm"], ["diaper", "Tã và vệ sinh"], ["clothes", "Quần áo"],
  ["toys", "Đồ chơi và sách"], ["medical", "Khám bệnh và thuốc"], ["vaccine", "Tiêm chủng"], ["school", "Giáo dục và trường học"],
  ["gear", "Đồ dùng cho bé"], ["play", "Vui chơi và du lịch"], ["other", "Chi phí khác"],
] as const;
export type Group = typeof GROUPS[number][0];
export const groupLabel = (key: string) => GROUPS.find(([k]) => k === key)?.[1] ?? "Chi phí khác";

export const MODES = [["shared", "Chi phí chung"], ["equal", "Chia đều"], ["amount", "Theo số tiền"], ["percent", "Theo tỷ lệ"]] as const;
export type Mode = typeof MODES[number][0];

export type Refund = { txId: string; amount: number };
export type ExpenseLink = {
  /** Finance workspace the transaction belongs to. */
  scope: string; txId: string;
  /** Transaction amount when allocated; a different amount now needs review. */
  base: number;
  /** Child-related part of the transaction. */
  portion: number;
  mode: Mode; kids: string[];
  /** Amounts or percentages aligned with `kids`; empty for shared and equal. */
  values: number[];
  /** Overrides the category mapping for this one transaction. */
  group: Group | "";
  /** Health record ids paid by this invoice. */
  records: string[];
  refunds: Refund[];
};
export type CategoryMap = { scope: string; id: string; group: Group };
export type Fund = { scope: string; kind: "goal" | "saving"; id: string; childId: string };
/** The finance category whose transactions are the children's expenses, per workspace. */
export type ChildRoot = { scope: string; id: string };
export type ExpenseDoc = { version: 1; links: ExpenseLink[]; categories: CategoryMap[]; funds: Fund[]; roots?: ChildRoot[] };
export const emptyExpenses = (): ExpenseDoc => ({ version: 1, links: [], categories: [], funds: [] });
export const EXPENSE_LIMITS = { links: 5000, categories: 500, funds: 200, roots: 50, kids: 12, records: 60, refunds: 30, amount: 1e13 } as const;

/* ---------- validation ---------- */
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Finance ids are database text, not Family Care ids. */
const ref = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 80;
const money = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= EXPENSE_LIMITS.amount;
const unique = (keys: string[]) => new Set(keys).size === keys.length;
const list = <T>(v: unknown, max: number, valid: (item: Record<string, unknown>) => boolean): v is T[] =>
  Array.isArray(v) && v.length <= max && v.every(item => object(item) && valid(item));
const isGroup = (v: unknown) => GROUPS.some(([key]) => key === v);

function validLink(l: Record<string, unknown>): boolean {
  const { kids, values, records, refunds, mode, portion } = l;
  if (!ref(l.scope) || !ref(l.txId) || !money(l.base) || !money(portion) || portion > l.base) return false;
  if (!Array.isArray(kids) || kids.length > EXPENSE_LIMITS.kids || !kids.every(isId) || !unique(kids as string[])) return false;
  if (!Array.isArray(values) || !values.every(v => typeof v === "number" && v >= 0 && Number.isFinite(v))) return false;
  if (!Array.isArray(records) || records.length > EXPENSE_LIMITS.records || !records.every(isId) || !unique(records as string[])) return false;
  if (!(l.group === "" || isGroup(l.group))) return false;
  if (!list<Refund>(refunds, EXPENSE_LIMITS.refunds, r => ref(r.txId) && money(r.amount)) || !unique(refunds.map(r => r.txId)) ||
      refunds.reduce((sum, r) => sum + r.amount, 0) > portion) return false;
  if (mode === "shared") return !kids.length && !values.length;
  if (mode === "equal") return kids.length > 0 && !values.length;
  if (!kids.length || values.length !== kids.length) return false;
  const total = (values as number[]).reduce((sum, v) => sum + v, 0);
  if (mode === "amount") return (values as number[]).every(Number.isInteger) && total <= portion;
  return mode === "percent" && total <= 100.0001;
}

export function validateExpenses(raw: unknown): ExpenseDoc {
  if (!object(raw) || raw.version !== 1 ||
      !list<ExpenseLink>(raw.links, EXPENSE_LIMITS.links, validLink) || !unique(raw.links.map(l => `${l.scope}|${l.txId}`)) ||
      !unique(raw.links.flatMap(l => l.records.map(r => `${l.scope}|${r}`))) ||
      !list<CategoryMap>(raw.categories, EXPENSE_LIMITS.categories, c => ref(c.scope) && ref(c.id) && isGroup(c.group)) ||
      !unique(raw.categories.map(c => `${c.scope}|${c.id}`)) ||
      !list<Fund>(raw.funds, EXPENSE_LIMITS.funds, f => ref(f.scope) && ref(f.id) && (f.kind === "goal" || f.kind === "saving") && (f.childId === "" || isId(f.childId))) ||
      !unique(raw.funds.map(f => `${f.scope}|${f.kind}|${f.id}`)) ||
      (raw.roots !== undefined && (!list<ChildRoot>(raw.roots, EXPENSE_LIMITS.roots, c => ref(c.scope) && ref(c.id)) || !unique(raw.roots.map(c => c.scope))))) {
    throw new Error("Dữ liệu chi phí của bé không hợp lệ hoặc vượt giới hạn.");
  }
  return raw as ExpenseDoc;
}

/* ---------- allocation ---------- */
/** Whole dong split by weight. Leftover dong go to the largest remainders, then
 * to the earlier position, so the same input always splits the same way. */
export function splitAmount(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return weights.map(() => 0);
  const exact = weights.map(w => total * w / sum);
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => [v - parts[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left-- <= 0) break; parts[i]++; }
  return parts;
}

export type Share = { childId: string; amount: number };
/** Per-child amounts plus the unallocated shared rest; they always add up to `portion`. */
export function computeShares(link: Pick<ExpenseLink, "portion" | "mode" | "kids" | "values">): { shares: Share[]; shared: number } {
  const { portion, mode, kids, values } = link;
  if (mode === "shared" || !kids.length) return { shares: [], shared: portion };
  let amounts: number[];
  if (mode === "equal") {
    // Sorted so the extra dong does not depend on the order boxes were ticked.
    const sorted = [...kids].sort();
    const parts = splitAmount(portion, sorted.map(() => 1));
    amounts = kids.map(id => parts[sorted.indexOf(id)]);
  } else if (mode === "amount") amounts = kids.map((_, i) => values[i] ?? 0);
  else {
    const weights = kids.map((_, i) => Math.round((values[i] ?? 0) * 100));
    const rest = Math.max(0, 10_000 - weights.reduce((a, b) => a + b, 0));
    amounts = splitAmount(portion, [...weights, rest]).slice(0, kids.length);
  }
  return { shares: kids.map((childId, i) => ({ childId, amount: amounts[i] })), shared: portion - amounts.reduce((a, b) => a + b, 0) };
}

/** Only an ordinary expense can be a child cost: never income, transfers or saving/investment allocations. */
export const isLinkable = (t: Transaction, categories: readonly Category[]) =>
  t.amount > 0 && isRealExpenseTransaction(t, new Map(categories.map(c => [c.id, c])));

/** Allocations are whole dong, so a fractional ledger amount is compared rounded. */
export const wholeDong = (t: Pick<Transaction, "amount">) => Math.round(t.amount);

/* ---------- child category ---------- */
const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toLowerCase();
/** The chosen category (kept by id, so renaming it changes nothing), otherwise the
 * only expense category named "Con cái". Null means the parent has to choose. */
export function childCategory(doc: ExpenseDoc, scope: string, categories: readonly Category[]): Category | null {
  const chosen = doc.roots?.find(r => r.scope === scope)?.id;
  const kept = categories.find(c => c.id === chosen && c.type === "expense");
  if (kept) return kept;
  const named = categories.filter(c => c.type === "expense" && plain(c.name) === "con cai");
  return named.length === 1 ? named[0] : null;
}
export const setChildCategory = (doc: ExpenseDoc, scope: string, id: string): ExpenseDoc =>
  ({ ...doc, roots: [...(doc.roots ?? []).filter(r => r.scope !== scope), { scope, id }] });

/* ---------- changes ---------- */
const same = (a: { scope: string }, b: { scope: string }) => a.scope === b.scope;
/** Adds or replaces the one link of a transaction. A health record moves to the newest invoice. */
export function putLink(doc: ExpenseDoc, link: ExpenseLink): ExpenseDoc {
  const others = doc.links.filter(l => !(same(l, link) && l.txId === link.txId))
    .map(l => same(l, link) && l.records.some(r => link.records.includes(r)) ? { ...l, records: l.records.filter(r => !link.records.includes(r)) } : l);
  return { ...doc, links: [...others, link] };
}
export const removeLink = (doc: ExpenseDoc, scope: string, txId: string): ExpenseDoc =>
  ({ ...doc, links: doc.links.filter(l => !(l.scope === scope && l.txId === txId)) });
export const unlinkRecord = (doc: ExpenseDoc, scope: string, recordId: string): ExpenseDoc =>
  ({ ...doc, links: doc.links.map(l => l.scope === scope && l.records.includes(recordId) ? { ...l, records: l.records.filter(r => r !== recordId) } : l) });
export const mapCategory = (doc: ExpenseDoc, scope: string, id: string, group: Group | ""): ExpenseDoc => ({
  ...doc, categories: [...doc.categories.filter(c => !(c.scope === scope && c.id === id)), ...group ? [{ scope, id, group }] : []],
});
export const putFund = (doc: ExpenseDoc, fund: Fund): ExpenseDoc =>
  ({ ...doc, funds: [...doc.funds.filter(f => !(f.scope === fund.scope && f.kind === fund.kind && f.id === fund.id)), fund] });
export const removeFund = (doc: ExpenseDoc, scope: string, kind: Fund["kind"], id: string): ExpenseDoc =>
  ({ ...doc, funds: doc.funds.filter(f => !(f.scope === scope && f.kind === kind && f.id === id)) });

/** Back to a shared expense. Paid health records and refunds stay on the link. */
export function resetAllocation(doc: ExpenseDoc, scope: string, txId: string): ExpenseDoc {
  const link = doc.links.find(l => l.scope === scope && l.txId === txId);
  if (!link) return doc;
  if (!link.records.length && !link.refunds.length) return removeLink(doc, scope, txId);
  return putLink(doc, { ...link, mode: "shared", kids: [], values: [] });
}

/** Why this link cannot be saved against today's finance data, or null. */
export function linkProblem(doc: ExpenseDoc, link: ExpenseLink, transactions: readonly Transaction[], categories: readonly Category[]): string | null {
  const byId = new Map(transactions.map(t => [t.id, t]));
  const tx = byId.get(link.txId);
  if (!tx) return "Không tìm thấy giao dịch, hoặc bạn không còn quyền truy cập.";
  if (!isLinkable(tx, categories)) return "Chỉ liên kết được giao dịch chi tiêu (không gồm chuyển tiền, tiết kiệm, đầu tư).";
  if (link.base !== wholeDong(tx)) return "Số tiền giao dịch vừa thay đổi. Hãy mở lại và phân bổ lại.";
  if (!(link.portion > 0)) return "Nhập số tiền dành cho con.";
  if (link.portion > wholeDong(tx)) return "Phần dành cho con không được vượt quá số tiền giao dịch.";
  if (link.mode !== "shared" && !link.kids.length) return "Chọn ít nhất một bé, hoặc chọn chi phí chung.";
  if (link.mode === "amount" && link.values.reduce((a, b) => a + b, 0) > link.portion) return "Tổng phân bổ cho các bé vượt quá số tiền dành cho con.";
  if (link.mode === "percent" && link.values.reduce((a, b) => a + b, 0) > 100.0001) return "Tổng tỷ lệ vượt quá 100%.";
  const used = new Map<string, number>();
  for (const other of doc.links) {
    if (other.scope !== link.scope || other.txId === link.txId) continue;
    for (const refund of other.refunds) used.set(refund.txId, (used.get(refund.txId) ?? 0) + refund.amount);
  }
  for (const refund of link.refunds) {
    const income = byId.get(refund.txId);
    if (!income || income.type !== "income") return "Khoản hoàn tiền phải là giao dịch thu còn tồn tại.";
    if (refund.amount + (used.get(refund.txId) ?? 0) > income.amount) return "Số hoàn tiền vượt quá giao dịch thu đã chọn.";
  }
  if (link.refunds.reduce((sum, r) => sum + r.amount, 0) > link.portion) return "Tổng hoàn tiền vượt quá phần chi cho con.";
  try { validateExpenses({ ...emptyExpenses(), links: [link] }); } catch { return "Phân bổ chưa hợp lệ. Kiểm tra lại các số tiền."; }
  return null;
}

/* ---------- reading ---------- */
/** `changed` = the transaction amount differs from the allocated one; `outside` =
 * the transaction is not in the child category. Only `ok` rows are in the totals. */
export type RowStatus = "ok" | "changed" | "missing" | "ineligible" | "outside";
export type ExpenseRow = {
  link: ExpenseLink; tx: Transaction | null; status: RowStatus; group: Group;
  shares: Share[]; shared: number; refunded: number; refundShares: Share[]; refundShared: number;
  /** A linked refund no longer matches any income transaction. */
  refundBroken: boolean;
  /** An allocation is stored; false for a transaction counted only because of its category. */
  saved: boolean;
  /** Counted at today's amount, but the split was made for a different one. */
  stale: boolean;
};

/** A stored split applied to today's amount of a child-category transaction: the
 * whole amount counts, and whatever was not given to a child is shared. */
function follow(link: ExpenseLink, amount: number): { link: ExpenseLink; shares: Share[]; shared: number; stale: boolean } {
  const part = link.portion === link.base ? amount : Math.min(link.portion, amount);
  const fits = link.mode !== "amount" || link.values.reduce((a, b) => a + b, 0) <= part;
  const shares = fits ? computeShares({ ...link, portion: part }).shares : [];
  return {
    link: { ...link, base: amount, portion: amount }, shares,
    shared: amount - shares.reduce((sum, s) => sum + s.amount, 0),
    stale: link.mode !== "shared" && link.base !== amount,
  };
}

/** Every transaction of the child category, merged with the stored allocations by
 * transaction id so nothing counts twice. Without a child category, only links. */
export function expenseRows(doc: ExpenseDoc, scope: string, transactions: readonly Transaction[], categories: readonly Category[]): ExpenseRow[] {
  const root = childCategory(doc, scope, categories)?.id;
  const byId = new Map(transactions.map(t => [t.id, t]));
  const categoryById = new Map(categories.map(c => [c.id, c]));
  const eligible = (t: Transaction) => t.amount > 0 && isRealExpenseTransaction(t, categoryById);
  const mapped = new Map(doc.categories.filter(c => c.scope === scope).map(c => [c.id, c.group]));
  const refundLeft = new Map(transactions.filter(t => t.type === "income").map(t => [t.id, t.amount]));

  const links = doc.links.filter(l => l.scope === scope);
  const linked = new Set(links.map(l => l.txId));
  const automatic: ExpenseLink[] = !root ? [] : transactions.filter(t => t.categoryId === root && !linked.has(t.id) && eligible(t))
    .map(t => ({ scope, txId: t.id, base: wholeDong(t), portion: wholeDong(t), mode: "shared", kids: [], values: [], group: "", records: [], refunds: [] }));

  return [...links, ...automatic].map(stored => {
    const tx = byId.get(stored.txId) ?? null;
    let status: RowStatus = !tx ? "missing" : !eligible(tx) ? "ineligible" : "ok";
    let applied = { link: stored, ...computeShares(stored), stale: false };
    if (status === "ok" && root) {
      if (tx!.categoryId !== root) status = "outside";
      else applied = follow(stored, wholeDong(tx!));
    } else if (status === "ok" && wholeDong(tx!) !== stored.base) status = "changed";
    const { link, shares, shared, stale } = applied;
    let refunded = 0, refundBroken = false;
    for (const refund of link.refunds) {
      const left = refundLeft.get(refund.txId) ?? 0;
      if (refund.amount > left || refunded + refund.amount > link.portion) { refundBroken = true; continue; }
      refundLeft.set(refund.txId, left - refund.amount);
      refunded += refund.amount;
    }
    const back = splitAmount(refunded, [...shares.map(s => s.amount), shared]);
    return {
      link, tx, status, shares, shared, refunded, refundBroken, stale, saved: linked.has(link.txId),
      refundShares: shares.map((s, i) => ({ childId: s.childId, amount: back[i] })), refundShared: back[shares.length],
      group: link.group || mapped.get(tx?.categoryId ?? "") || "other",
    };
  });
}

/** Child filter: "" everything, "shared" the unallocated part, otherwise one child. */
export function amountFor(row: ExpenseRow, childId: string) {
  if (!childId) return row.link.portion;
  if (childId === "shared") return row.shared;
  return row.shares.find(s => s.childId === childId)?.amount ?? 0;
}
export function refundFor(row: ExpenseRow, childId: string) {
  if (!childId) return row.refunded;
  if (childId === "shared") return row.refundShared;
  return row.refundShares.find(s => s.childId === childId)?.amount ?? 0;
}

export type Range = { from: string; to: string };
export const inRange = (date: string, range: Range) => date.slice(0, 10) >= range.from && date.slice(0, 10) <= range.to;
export const countedRows = (rows: readonly ExpenseRow[], range: Range, childId = "") =>
  rows.filter((r): r is ExpenseRow & { tx: Transaction } => r.status === "ok" && inRange(r.tx!.date, range) && amountFor(r, childId) > 0);

export function summarize(rows: readonly ExpenseRow[], range: Range, childId = "") {
  const counted = countedRows(rows, range, childId);
  const perChild: Record<string, number> = {}, perGroup: Record<string, number> = {};
  let total = 0, shared = 0, refunded = 0;
  for (const row of counted) {
    const amount = amountFor(row, childId);
    total += amount;
    refunded += refundFor(row, childId);
    perGroup[row.group] = (perGroup[row.group] ?? 0) + amount;
    if (!childId || childId === "shared") shared += row.shared;
    for (const s of row.shares) if (!childId || childId === s.childId) perChild[s.childId] = (perChild[s.childId] ?? 0) + s.amount;
  }
  return { total, shared, refunded, net: total - refunded, perChild, perGroup, count: counted.length };
}

/* ---------- periods ---------- */
export const PERIODS = [["month", "Tháng này"], ["lastMonth", "Tháng trước"], ["quarter", "Quý này"], ["year", "Năm nay"], ["custom", "Tùy chọn"]] as const;
export type Period = typeof PERIODS[number][0];

const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const monthsFrom = (start: string, months: number): Range => ({ from: start, to: addDays(addMonths(start, months), -1) });

export function periodRange(period: Period, today: string, custom: Range): Range {
  switch (period) {
    case "month": return monthsFrom(monthStart(today), 1);
    case "lastMonth": return monthsFrom(addMonths(monthStart(today), -1), 1);
    case "quarter": {
      const first = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1;
      return monthsFrom(`${today.slice(0, 4)}-${String(first).padStart(2, "0")}-01`, 3);
    }
    case "year": return monthsFrom(`${today.slice(0, 4)}-01-01`, 12);
    default: return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
  }
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** The period just before. A period still running is compared with the same stretch of it. */
export function previousRange(period: Period, range: Range, today: string): Range {
  if (period === "custom") {
    const length = days(range.from, range.to);
    const to = addDays(range.from, -1);
    return { from: addDays(to, -length), to };
  }
  const months = period === "year" ? 12 : period === "quarter" ? 3 : 1;
  const from = addMonths(range.from, -months);
  const full = addDays(range.from, -1);
  if (today < range.from || today >= range.to) return { from, to: full };
  const same = addDays(from, days(range.from, today));
  return { from, to: same < full ? same : full };
}

/** Percent change, or null when the previous period has nothing to compare with. */
export const changePercent = (current: number, previous: number) =>
  previous > 0 ? Math.round((current - previous) / previous * 100) : null;

/** Twelve calendar months ending with the month of `to`. */
export function monthlyTrend(rows: readonly ExpenseRow[], to: string, childId = "") {
  return Array.from({ length: 12 }, (_, i) => {
    const start = addMonths(monthStart(to), i - 11);
    const month = monthsFrom(start, 1);
    return {
      month: start.slice(0, 7),
      current: summarize(rows, month, childId).total,
      previous: summarize(rows, monthsFrom(addMonths(start, -12), 1), childId).total,
    };
  });
}
