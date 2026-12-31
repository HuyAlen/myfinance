/** Family Care P6.4: choosing how one or many transactions are shared. Pure; only
 * allocation metadata is ever produced, never a change to a finance record. */
import type { Category, Transaction } from "@/src/types/finance";
import {
  childCategory, linkProblem, putLink, removeLink, wholeDong, type ExpenseDoc, type ExpenseLink, type ExpenseRow,
} from "./expenses";

/** What the parent picks. "one" is stored as an equal split with a single child. */
export const METHODS = [["shared", "Chi phí chung"], ["one", "Toàn bộ cho một bé"], ["equal", "Chia đều"], ["percent", "Theo tỷ lệ"], ["amount", "Theo số tiền"]] as const;
export type Method = typeof METHODS[number][0];
export type Split = { method: Method; kids: string[]; values: Record<string, string> };
type Extras = Partial<Pick<ExpenseLink, "portion" | "group" | "records" | "refunds">>;

export const methodOf = (link: Pick<ExpenseLink, "mode" | "kids"> | undefined): Method =>
  !link || link.mode === "shared" ? "shared" : link.mode === "equal" && link.kids.length === 1 ? "one" : link.mode;

const linkOf = (doc: ExpenseDoc, scope: string, txId: string) => doc.links.find(l => l.scope === scope && l.txId === txId);
const inChildCategory = (doc: ExpenseDoc, scope: string, tx: Transaction, categories: readonly Category[]) =>
  tx.categoryId === childCategory(doc, scope, categories)?.id;

/** The link a split would store for one transaction. What the form does not ask
 * about (paid records, refunds, group, the child's part) is carried over. */
export function buildLink(doc: ExpenseDoc, scope: string, tx: Transaction, split: Split, categories: readonly Category[], extras: Extras = {}): ExpenseLink {
  const current = linkOf(doc, scope, tx.id);
  const mode = split.method === "one" ? "equal" : split.method;
  const kids = mode === "shared" ? [] : split.method === "one" ? split.kids.slice(0, 1) : split.kids;
  const full = wholeDong(tx);
  return {
    scope, txId: tx.id, base: full, mode, kids,
    portion: inChildCategory(doc, scope, tx, categories) ? full : extras.portion ?? Math.min(current?.portion ?? full, full),
    values: mode === "amount" || mode === "percent" ? kids.map(id => Number((split.values[id] ?? "").replace(",", ".")) || 0) : [],
    group: extras.group ?? current?.group ?? "", records: extras.records ?? current?.records ?? [], refunds: extras.refunds ?? current?.refunds ?? [],
  };
}

/** What is missing from a split before it can be checked against the ledger. */
export function splitProblem(link: ExpenseLink, method: Method): string | null {
  if (method === "one" && link.kids.length !== 1) return "Chọn một bé.";
  if (method !== "shared" && !link.kids.length) return "Chọn ít nhất một bé, hoặc chọn chi phí chung.";
  if ((method === "amount" || method === "percent") && !link.values.some(v => v > 0)) return `Nhập ${method === "amount" ? "số tiền" : "tỷ lệ"} cho ít nhất một bé.`;
  return null;
}

export type Failure = { txId: string; problem: string };
/** Applies every allocation that can be saved and names the ones that cannot. */
export function applyAllocations(
  doc: ExpenseDoc, items: readonly { link: ExpenseLink; method: Method }[], transactions: readonly Transaction[], categories: readonly Category[],
): { doc: ExpenseDoc; saved: string[]; failed: Failure[] } {
  let next = doc;
  const saved: string[] = [], failed: Failure[] = [];
  for (const { link, method } of items) {
    const problem = splitProblem(link, method) ?? linkProblem(next, link, transactions, categories);
    if (problem) { failed.push({ txId: link.txId, problem }); continue; }
    const tx = transactions.find(t => t.id === link.txId)!;
    // A child-category expense with nothing to remember is shared without any link.
    const plain = link.mode === "shared" && !link.records.length && !link.refunds.length && !link.group && inChildCategory(next, link.scope, tx, categories);
    next = plain ? removeLink(next, link.scope, link.txId) : putLink(next, link);
    saved.push(link.txId);
  }
  return { doc: next, saved, failed };
}

/** Transactions whose existing split between children would be replaced. */
export function overwritten(doc: ExpenseDoc, links: readonly ExpenseLink[]): string[] {
  const shape = (l: ExpenseLink) => JSON.stringify([l.mode, l.portion, l.kids.map((id, i) => [id, l.values[i] ?? 0]).sort()]);
  return links.filter(l => { const current = linkOf(doc, l.scope, l.txId); return current && current.mode !== "shared" && shape(current) !== shape(l); }).map(l => l.txId);
}

export type PickState = "shared" | "allocated" | "review";
export const PICK_STATES = [["all", "Mọi trạng thái"], ["shared", "Chi phí chung"], ["allocated", "Đã phân bổ"], ["review", "Cần đối soát"]] as const;
export const pickState = (row: ExpenseRow | undefined): PickState =>
  row && (row.status !== "ok" || row.stale || row.refundBroken) ? "review" : row?.shares.length ? "allocated" : "shared";

const plain = (text: string) => text.normalize("NFC").toLocaleLowerCase("vi");
/** Matches the description, the amount with or without separators, the date either way round and the wallet. */
export function matchesSearch(tx: Pick<Transaction, "note" | "amount" | "date">, wallet: string, query: string): boolean {
  const needle = plain(query.trim());
  if (!needle) return true;
  const day = tx.date.slice(0, 10);
  return plain([tx.note, tx.amount, new Intl.NumberFormat("vi-VN").format(tx.amount), day, day.split("-").reverse().join("/"), wallet].join(" | ")).includes(needle);
}
