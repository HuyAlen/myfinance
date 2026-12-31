"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, Link2, SlidersHorizontal, Split as SplitIcon } from "lucide-react";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { useToast } from "@/src/components/ui/ToastProvider";
import { WalletBrandLogo } from "@/src/components/wallets/WalletBrandLogo";
import { applyAllocations, buildLink, matchesSearch, METHODS, methodOf, overwritten, pickState, PICK_STATES, splitProblem, type Failure, type Method, type Split } from "@/src/lib/family-care/allocation";
import { fullDate, type Child } from "@/src/lib/family-care/familyCare";
import {
  childCategory, computeShares, expenseRows, GROUPS, inRange, isLinkable, linkProblem, periodRange, PERIODS, resetAllocation, wholeDong,
  type ExpenseDoc, type ExpenseLink, type ExpenseRow, type Group, type Period, type Range, type Refund,
} from "@/src/lib/family-care/expenses";
import type { HealthEntry } from "@/src/lib/family-care/healthLog";
import { isConsult } from "@/src/lib/family-care/vaccination";
import type { ChildFinanceData } from "@/src/lib/family-care/useChildFinance";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { formatVND } from "@/src/services/finance/financeCalculations";
import type { Transaction } from "@/src/types/finance";
import { Who, type ExpenseFilter } from "./ExpenseViews";
import { Avatar, CHILD_TONES, chip, DateField, Empty, FamilyModal, Field, FIELD, FORM, FormFooter, LABEL, PRIMARY, SECONDARY } from "./shared";

type Ready = {
  data: FamilyCareData; doc: ExpenseDoc; money: ChildFinanceData; scope: string;
  kids: Child[]; images: Record<string, string>; entries: HealthEntry[]; onClose: () => void;
};
type Draft = { childId?: string; recordId?: string };

const AMOUNT = "whitespace-nowrap font-extrabold tabular-nums";
const digits = (n: number) => n > 0 ? String(Math.round(n)) : "";
const toneOf = (child: Child | undefined) => child ? CHILD_TONES[child.color].tone : "fc-tone-slate";

function TxHeader({ tx, money }: { tx: Transaction; money: ChildFinanceData }) {
  const wallet = money.wallets.find(w => w.id === tx.walletId);
  return <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 pb-3" data-tx-header>
    <WalletBrandLogo wallet={wallet} size="sm" />
    <div className="min-w-0 flex-1 basis-40">
      <p className="break-words text-sm font-bold text-slate-900">{tx.note}</p>
      <p className="break-words text-xs text-slate-500">{fullDate(tx.date.slice(0, 10))} · {wallet?.name ?? "Ví đã xóa"}</p>
    </div>
    <p className={`${AMOUNT} ml-auto text-lg text-(--fc-expense)`}>{formatVND(tx.amount)}</p>
  </div>;
}

/** Method and children, shared by the single and the bulk form. */
function SplitFields({ split, onChange, kids, images }: { split: Split; onChange: (next: Split) => void; kids: Child[]; images: Record<string, string> }) {
  const pick = (method: Method) => {
    const kidsFor = method === "one" ? split.kids.slice(0, 1) : method === "equal" && !split.kids.length ? kids.map(c => c.id) : split.kids;
    onChange({ ...split, method, kids: kidsFor });
  };
  const toggle = (id: string) => onChange({ ...split, kids: split.method === "one" ? [id] : split.kids.includes(id) ? split.kids.filter(x => x !== id) : [...split.kids, id] });
  return <>
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><p className={LABEL}>Cách phân bổ</p>
        <button type="button" className={SECONDARY} onClick={() => onChange({ ...split, method: "equal", kids: kids.map(c => c.id) })}><SplitIcon size={16} />Chia đều cho cả {kids.length} bé</button>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label="Cách phân bổ">{METHODS.map(([key, label]) => <button key={key} type="button" className={chip(split.method === key)} aria-pressed={split.method === key} onClick={() => pick(key)}>{label}</button>)}</div>
    </div>
    {split.method !== "shared" && <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label="Chọn bé">
      {kids.map(child => { const on = split.kids.includes(child.id); return <button key={child.id} type="button" aria-pressed={on} onClick={() => toggle(child.id)}
        className={`${toneOf(child)} inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full border py-1 pr-4 pl-1.5 text-sm font-bold focus-visible:ring-2 focus-visible:ring-blue-500 ${on ? "border-(--tone) bg-(--tone-soft) text-(--tone)" : "border-slate-200 bg-white text-slate-600"}`}>
        <Avatar child={child} images={images} size="size-8" /><span className="min-w-0 break-words">{child.nickname}</span>
      </button>; })}
    </div>}
  </>;
}

/** One field per child for the two methods that need a number. */
function ValueFields({ split, onChange, kids, suffix = "" }: { split: Split; onChange: (next: Split) => void; kids: Child[]; suffix?: string }) {
  if (split.method !== "amount" && split.method !== "percent") return null;
  const set = (id: string, value: string) => onChange({ ...split, values: { ...split.values, [id]: value } });
  return <div className="grid min-w-0 grid-cols-1 gap-3 min-[460px]:grid-cols-2">{split.kids.map(id => {
    const name = kids.find(c => c.id === id)?.nickname ?? "bé";
    return split.method === "amount"
      ? <CurrencyInput key={id} label={`Số tiền cho ${name}${suffix}`} value={split.values[id] ?? ""} onChange={v => set(id, v.slice(0, 13))} />
      : <Field key={id} label={`Tỷ lệ cho ${name} (%)${suffix}`}><input className={FIELD} inputMode="decimal" value={split.values[id] ?? ""} onChange={e => set(id, e.target.value.slice(0, 6))} /></Field>;
  })}</div>;
}

/** The stacked bar and the figures behind it: always what saving would store. */
function Result({ link, tx, kids, images }: { link: ExpenseLink; tx: Transaction; kids: Child[]; images: Record<string, string> }) {
  const { shares, shared } = computeShares(link);
  const given = link.portion - shared;
  const parts = [...shares.map(s => ({ id: s.childId, amount: s.amount })), { id: "", amount: shared }];
  return <div className="grid min-w-0 gap-2 rounded-2xl bg-slate-50 p-3" data-preview aria-live="polite">
    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true" data-split-bar>
      {parts.filter(p => p.amount > 0).map(p => <span key={p.id} className={`${p.id ? toneOf(kids.find(c => c.id === p.id)) : "fc-tone-blue"} min-w-1 bg-(--tone)`} style={{ flexGrow: p.amount / link.portion, flexBasis: 0 }} />)}
    </div>
    <dl className="grid gap-1 text-sm">
      {parts.map(p => { const child = kids.find(c => c.id === p.id); return <div key={p.id || "shared"} className={`${p.id ? toneOf(child) : "fc-tone-blue"} flex min-w-0 items-center justify-between gap-2`}>
        <dt className="flex min-w-0 items-center gap-2 font-semibold text-slate-700">{child ? <Avatar child={child} images={images} size="size-6" /> : <span className="mx-1.5 size-3 shrink-0 rounded-full bg-(--tone)" aria-hidden="true" />}<span className="min-w-0 break-words">{child?.nickname ?? "Chung, chưa phân bổ"}</span></dt>
        <dd className={`${AMOUNT} ${p.amount < 0 ? "text-rose-700" : "text-(--tone)"}`}>{formatVND(p.amount)}</dd>
      </div>; })}
    </dl>
    <p className="flex flex-wrap justify-between gap-x-3 border-t border-slate-200 pt-2 text-xs font-semibold text-slate-600" data-split-total>
      <span>Đã phân bổ {formatVND(given)}</span><span className={shared < 0 ? "text-rose-700" : ""}>Còn lại {formatVND(shared)}</span>
      {link.portion < tx.amount && <span>Không tính cho con {formatVND(tx.amount - link.portion)}</span>}
    </p>
  </div>;
}

const recordLabel = (e: HealthEntry) => e.kind === "vaccine" ? `${isConsult(e) ? "" : "Tiêm "}${e.name}${e.dose ? " " + e.dose : ""}` : e.kind === "visit" ? `Khám ${e.place || e.reason}` : e.kind === "medication" ? `Thuốc ${e.name}` : "";

/** Every option of a single transaction. */
export function AllocationForm({ txId, draft, data, doc, money, scope, kids, images, entries, onDone, onBack }: Ready & { txId: string; draft: Draft; onDone: () => void; onBack?: () => void }) {
  const toast = useToast();
  const tx = money.transactions.find(t => t.id === txId);
  const current = doc.links.find(l => l.scope === scope && l.txId === txId);
  // In the child category the whole amount is child spending; there is no part to enter.
  const whole = Boolean(tx) && tx!.categoryId === childCategory(doc, scope, money.categories)?.id;
  const preset = current ? current.kids : draft.childId ? [draft.childId] : [];
  const [portion, setPortion] = useState(() => digits(current && tx ? Math.min(current.portion, wholeDong(tx)) : tx?.amount ?? 0));
  const [split, setSplit] = useState<Split>(() => ({
    method: current ? methodOf(current) : draft.childId ? "one" : "shared", kids: preset,
    values: Object.fromEntries((current?.values ?? []).map((v, i) => [current!.kids[i], String(v)])),
  }));
  const [group, setGroup] = useState<Group | "">(current?.group ?? "");
  const [records, setRecords] = useState<string[]>(() => [...new Set([...current?.records ?? [], ...draft.recordId ? [draft.recordId] : []])]);
  const [refunds, setRefunds] = useState<Refund[]>(current?.refunds ?? []);
  const [problem, setProblem] = useState<string | null>(null);

  if (!tx) return <div className="grid gap-3 p-4 sm:p-6"><Empty title="Không tìm thấy giao dịch" /><button type="button" className={SECONDARY} onClick={onBack ?? onDone}>Quay lại</button></div>;

  const children = kids.filter(c => !c.archived || preset.includes(c.id));
  const chosen = { ...split, kids: split.kids.filter(id => kids.some(c => c.id === id)) };
  const link = buildLink(doc, scope, tx, chosen, money.categories, { portion: Number(portion) || 0, group, records, refunds });
  const costed = entries.filter(e => (e.kind === "vaccine" || e.kind === "visit" || e.kind === "medication") && (!link.kids.length || link.kids.includes(e.childId) || records.includes(e.id)));
  const incomes = money.transactions.filter(t => t.type === "income" && !refunds.some(r => r.txId === t.id) && t.date >= tx.date.slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 50);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { setProblem(null); set(v); };
  const change = edit(setSplit);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const early = splitProblem(link, split.method) ?? linkProblem(doc, link, money.transactions, money.categories);
    if (early) return setProblem(early);
    let failed: Failure[] = [];
    const saved = await data.updateExpenses(latest => {
      const result = applyAllocations(latest, [{ link, method: split.method }], money.transactions, money.categories);
      failed = result.failed;
      return result.doc;
    });
    if (failed.length) return setProblem(failed[0].problem);
    if (saved) { toast.success("Đã lưu phân bổ chi phí."); onDone(); }
  }

  return <form className={FORM} onSubmit={submit} noValidate data-allocation>
    <TxHeader tx={tx} money={money} />
    {current && current.base !== wholeDong(tx) && <p className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">Số tiền đã đổi từ {formatVND(current.base)} thành {formatVND(tx.amount)}. Kiểm tra lại rồi lưu.</p>}
    {!whole && <CurrencyInput label="Số tiền dành cho con" value={portion} onChange={edit(v => setPortion(v.slice(0, 13)))} />}
    <SplitFields split={chosen} onChange={change} kids={children} images={images} />
    <ValueFields split={chosen} onChange={change} kids={kids} />
    <Result link={link} tx={tx} kids={kids} images={images} />
    <Field label="Nhóm chi"><select className={FIELD} value={group} onChange={e => edit(setGroup)(e.target.value as Group | "")}>
      <option value="">Theo danh mục của giao dịch</option>{GROUPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></Field>
    {costed.length > 0 && <details className="border-t border-slate-100" open={records.length > 0}>
      <summary className="flex min-h-11 items-center text-sm font-semibold text-slate-700">Hồ sơ y tế được thanh toán ({records.length})</summary>
      <div className="grid gap-1">{costed.map(e => <label key={e.id} className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" className="size-5 shrink-0" checked={records.includes(e.id)} onChange={() => edit(setRecords)(records.includes(e.id) ? records.filter(id => id !== e.id) : [...records, e.id])} />
        <span className="min-w-0 break-words">{kids.find(c => c.id === e.childId)?.nickname} · {recordLabel(e)}</span></label>)}</div>
    </details>}
    <details className="border-t border-slate-100" open={refunds.length > 0}>
      <summary className="flex min-h-11 items-center text-sm font-semibold text-slate-700">Được hoàn tiền hoặc bù lại ({refunds.length})</summary>
      <div className="grid gap-2">
        {refunds.map(refund => <div key={refund.txId} className="grid gap-1.5">
          <p className="break-words text-xs text-slate-600">{money.transactions.find(t => t.id === refund.txId)?.note ?? "Giao dịch thu đã xóa"}</p>
          <div className="flex items-end gap-2"><CurrencyInput className="min-w-0 flex-1" value={digits(refund.amount)} onChange={v => edit(setRefunds)(refunds.map(r => r.txId === refund.txId ? { ...r, amount: Number(v.slice(0, 13)) } : r))} />
            <button type="button" className={SECONDARY} onClick={() => edit(setRefunds)(refunds.filter(r => r.txId !== refund.txId))}>Bỏ</button></div>
        </div>)}
        <Field label="Chọn giao dịch thu"><select className={FIELD} value="" onChange={e => {
          const income = incomes.find(t => t.id === e.target.value);
          if (income) edit(setRefunds)([...refunds, { txId: income.id, amount: Math.min(income.amount, link.portion) }]);
        }}><option value="">Không chọn</option>{incomes.map(t => <option key={t.id} value={t.id}>{fullDate(t.date.slice(0, 10))} · {t.note} · {formatVND(t.amount)}</option>)}</select></Field>
        <p className="text-xs text-slate-500">Tổng chi vẫn giữ nguyên như trang Giao dịch; số hoàn hiển thị riêng.</p>
      </div>
    </details>
    {current && (!whole || current.mode !== "shared") && <button type="button" className={SECONDARY + " justify-self-start"} disabled={data.saving} onClick={async () => { if (await data.updateExpenses(d => resetAllocation(d, scope, tx.id))) onDone(); }}>{whole ? "Đặt về chi phí chung" : "Bỏ phân bổ (giữ giao dịch)"}</button>}
    <FormFooter error={problem ?? data.error} saving={data.saving} onClose={onDone} secondary={onBack && <button type="button" className={SECONDARY} onClick={onBack}><ArrowLeft size={16} />Quay lại</button>} />
  </form>;
}

/** One method for several transactions, each previewed with its own amounts. */
function BulkForm({ txIds, draft, data, doc, money, scope, kids, images, onDone, onBack }: Ready & { txIds: string[]; draft: Draft; onDone: (saved: string[]) => void; onBack: () => void }) {
  const toast = useToast();
  const list = money.transactions.filter(t => txIds.includes(t.id)).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const children = kids.filter(c => !c.archived);
  const [split, setSplit] = useState<Split>(() => ({ method: draft.childId ? "one" : "equal", kids: draft.childId ? [draft.childId] : children.map(c => c.id), values: {} }));
  // Money is typed per transaction: one amount never carries over to another.
  const [amounts, setAmounts] = useState<Record<string, Record<string, string>>>({});
  const [failed, setFailed] = useState<Failure[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const change = (next: Split) => { setSplit(next); setProblem(null); setFailed([]); };
  const splitFor = (id: string): Split => split.method === "amount" ? { ...split, values: amounts[id] ?? {} } : split;
  const items = list.map(tx => ({ tx, method: split.method, link: buildLink(doc, scope, tx, splitFor(tx.id), money.categories) }));

  async function save() {
    let outcome = { saved: [] as string[], failed: [] as Failure[] };
    const ok = await data.updateExpenses(latest => {
      const result = applyAllocations(latest, items, money.transactions, money.categories);
      outcome = result;
      return result.doc;
    });
    if (!ok) return;
    setFailed(outcome.failed);
    if (outcome.saved.length) toast.success(`Đã lưu ${outcome.saved.length}/${items.length} giao dịch.`);
    onDone(outcome.saved);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = items.flatMap(i => { const why = splitProblem(i.link, i.method) ?? linkProblem(doc, i.link, money.transactions, money.categories); return why ? [{ txId: i.tx.id, problem: why }] : []; });
    setFailed(invalid);
    if (invalid.length === items.length) return setProblem("Chưa giao dịch nào lưu được. Xem lỗi ở từng dòng.");
    const replaced = overwritten(doc, items.map(i => i.link)).length;
    if (!replaced && !invalid.length) return void save();
    setConfirm({
      title: replaced ? `Ghi đè phân bổ của ${replaced} giao dịch?` : "Lưu các giao dịch hợp lệ?", confirmText: replaced ? "Ghi đè và lưu" : "Lưu", variant: "danger",
      description: [replaced ? "Cách chia đã lưu trước đó sẽ được thay bằng cách chia mới." : "", invalid.length ? `${invalid.length} giao dịch còn lỗi sẽ không được lưu.` : ""].filter(Boolean).join(" "),
      onConfirm: save,
    });
  }

  return <>
    <form className={FORM} onSubmit={submit} noValidate data-bulk>
      <p className="text-sm text-slate-600"><b className="text-slate-900">{list.length} giao dịch</b> · tổng <b className={`${AMOUNT} text-(--fc-expense)`}>{formatVND(list.reduce((s, t) => s + t.amount, 0))}</b></p>
      <SplitFields split={split} onChange={change} kids={children} images={images} />
      {split.method === "percent" && <ValueFields split={split} onChange={change} kids={kids} />}
      <div className="grid min-w-0 gap-1">
        <h3 className="text-sm font-bold text-slate-900">Xem trước từng giao dịch</h3>
        <ul className="grid min-w-0 grid-cols-1 divide-y divide-slate-100">{items.map(({ tx, link }) => {
          const error = failed.find(f => f.txId === tx.id);
          return <li key={tx.id} className="grid min-w-0 gap-2 py-2.5" data-bulk-item={tx.note}>
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
              <span className="min-w-0 break-words text-sm font-semibold text-slate-900">{tx.note} <span className="text-xs font-normal text-slate-500">{fullDate(tx.date.slice(0, 10))}</span></span>
              <span className={`${AMOUNT} text-sm text-slate-900`}>{formatVND(tx.amount)}</span>
            </div>
            {split.method === "amount" && <ValueFields split={splitFor(tx.id)} kids={kids} onChange={next => { setAmounts(prev => ({ ...prev, [tx.id]: next.values })); setProblem(null); setFailed([]); }} />}
            <Who kids={kids} detail row={computeShares(link)} />
            {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error.problem}</p>}
          </li>;
        })}</ul>
      </div>
      <FormFooter error={problem ?? data.error} saving={data.saving} onClose={onBack} submitLabel={`Lưu ${list.length} giao dịch`} disabled={!list.length}
        secondary={<button type="button" className={SECONDARY} onClick={onBack}><ArrowLeft size={16} />Quay lại</button>} />
    </form>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}

const PICK_PERIODS = [...PERIODS, ["all", "Mọi thời gian"]] as const;
type PickPeriod = Period | "all";
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_6rem_9.5rem_8.5rem_12rem]";

/** Picks transactions, then allocates them without leaving the dialog, so the
 * filters, the selection and the scroll position are still there afterwards. */
export default function AllocationFlow({ draft, filter, today, ...ready }: Ready & { draft: Draft; filter: ExpenseFilter; today: string }) {
  const { doc, money, scope, kids, onClose } = ready;
  const single = Boolean(draft.recordId);
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<PickPeriod>(single ? "all" : filter.period);
  const [custom, setCustom] = useState<Range>(filter.custom);
  const [walletId, setWallet] = useState("");
  const [state, setState] = useState<typeof PICK_STATES[number][0]>("all");
  const [childId, setChild] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [limit, setLimit] = useState(50);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string[] | null>(null);
  const [unsaved, setUnsaved] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const position = useRef(0);
  useEffect(() => { if (!editing && scroller.current) scroller.current.scrollTop = position.current; }, [editing]);

  const root = childCategory(doc, scope, money.categories);
  const rows = new Map<string, ExpenseRow>(expenseRows(doc, scope, money.transactions, money.categories).map(r => [r.link.txId, r]));
  const linked = new Set(doc.links.filter(l => l.scope === scope).map(l => l.txId));
  // A health record may be paid by any expense; allocation only concerns child spending.
  const all = money.transactions.filter(t => isLinkable(t, money.categories) && (single || !root || t.categoryId === root.id || linked.has(t.id)));
  const range = period === "all" ? null : periodRange(period, today, custom);
  const walletName = (id: string) => money.wallets.find(w => w.id === id)?.name ?? "Ví đã xóa";
  const list = all.filter(t => (!range || inRange(t.date, range)) && (!walletId || t.walletId === walletId)
    && (state === "all" || pickState(rows.get(t.id)) === state)
    && (!childId || rows.get(t.id)?.shares.some(s => s.childId === childId))
    && matchesSearch(t, walletName(t.walletId), query))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  const picked = all.filter(t => selected.includes(t.id));
  const hidden = picked.filter(t => !list.some(x => x.id === t.id)).length;
  const allOn = list.length > 0 && list.every(t => selected.includes(t.id));
  const active = [walletId, state !== "all", childId, period !== (single ? "all" : filter.period)].filter(Boolean).length;
  const allocate = (ids: string[]) => { position.current = scroller.current?.scrollTop ?? 0; setUnsaved(0); setEditing(ids); };
  const finish = (saved: string[]) => {
    setUnsaved((editing?.length ?? 0) - saved.length);
    setSelected(prev => prev.filter(id => !saved.includes(id)));
    // Anything that failed stays on screen with its reason.
    if (saved.length === editing?.length) setEditing(null);
  };

  return <FamilyModal title="Phân bổ chi phí cho con" size="4xl" fill={!editing} onClose={onClose} icon={<Link2 size={18} />}>
    {editing ? editing.length === 1
      ? <AllocationForm {...ready} txId={editing[0]} draft={draft} onBack={() => setEditing(null)} onDone={single ? onClose : () => finish(editing)} />
      : <BulkForm {...ready} txIds={editing} draft={draft} onBack={() => setEditing(null)} onDone={finish} />
      : <div className="flex min-h-0 flex-1 flex-col" data-picker>
        <div className="grid shrink-0 gap-2 border-b border-slate-100 px-3 py-2 sm:px-5">
          <div className="flex min-w-0 gap-2">
            <input className={FIELD} type="search" aria-label="Tìm trong giao dịch" placeholder="Tìm mô tả, số tiền, ngày, ví" value={query} onChange={e => setQuery(e.target.value)} />
            <button type="button" className={SECONDARY + " shrink-0 md:hidden"} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(v => !v)}><SlidersHorizontal size={16} />Lọc{active > 0 && ` (${active})`}</button>
          </div>
          <div className={`${filtersOpen ? "grid max-h-52 overflow-y-auto" : "hidden"} grid-cols-2 gap-2 md:grid md:max-h-none md:grid-cols-4 md:overflow-visible`} data-picker-filters>
            <select className={FIELD} aria-label="Lọc theo kỳ" value={period} onChange={e => setPeriod(e.target.value as PickPeriod)}>{PICK_PERIODS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            <select className={FIELD} aria-label="Lọc theo ví" value={walletId} onChange={e => setWallet(e.target.value)}><option value="">Mọi ví</option>{[...new Set(all.map(t => t.walletId))].map(id => <option key={id} value={id}>{walletName(id)}</option>)}</select>
            <select className={FIELD} aria-label="Lọc theo trạng thái" value={state} onChange={e => setState(e.target.value as typeof state)}>{PICK_STATES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            <select className={FIELD} aria-label="Lọc theo bé" value={childId} onChange={e => setChild(e.target.value)}><option value="">Mọi bé</option>{kids.map(c => <option key={c.id} value={c.id}>{c.nickname}</option>)}</select>
            {period === "custom" && <div className="col-span-2 grid grid-cols-2 gap-2 md:col-span-4 md:max-w-md">
              <DateField id="pick-from" label="Từ ngày" value={custom.from} onChange={v => { if (v) setCustom({ ...custom, from: v }); }} onValid={() => undefined} />
              <DateField id="pick-to" label="Đến ngày" value={custom.to} onChange={v => { if (v) setCustom({ ...custom, to: v }); }} onValid={() => undefined} />
            </div>}
          </div>
          {single && root && <p className="text-xs text-slate-500">Chỉ giao dịch thuộc danh mục {root.name} được tính vào chi phí của con.</p>}
          {unsaved > 0 && <p role="alert" className="text-xs font-semibold text-rose-700">{unsaved} giao dịch chưa lưu được.</p>}
          <div className="flex min-w-0 items-center gap-1">
            {!single && <label className="flex min-h-11 min-w-0 items-center gap-1 text-sm font-semibold text-slate-700">
              <span className="flex size-11 shrink-0 items-center justify-center"><input type="checkbox" className="size-5" checked={allOn} disabled={!list.length}
                onChange={() => setSelected(prev => allOn ? prev.filter(id => !list.some(t => t.id === id)) : [...new Set([...prev, ...list.map(t => t.id)])])} /></span>
              Chọn tất cả {list.length} kết quả
            </label>}
            <span className={`ml-auto hidden gap-3 text-xs font-semibold text-slate-500 md:grid md:pr-2 md:grid-cols-[6rem_9.5rem_8.5rem_12rem]`} aria-hidden="true"><span>Ngày</span><span>Ví</span><span className="text-right">Số tiền</span><span>Phân bổ</span></span>
          </div>
        </div>
        <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 [scrollbar-gutter:stable] sm:px-5" data-picker-list>
          {!list.length ? <div className="py-4"><Empty title="Không có giao dịch chi tiêu phù hợp" /></div> : <ul className="divide-y divide-slate-100">{list.slice(0, limit).map(tx => {
            const row = rows.get(tx.id), wallet = money.wallets.find(w => w.id === tx.walletId), on = selected.includes(tx.id);
            return <li key={tx.id} className={`flex min-w-0 items-center gap-1 ${on ? "bg-blue-50" : ""}`} data-pick-row={tx.note}>
              {!single && <label className="flex size-11 shrink-0 items-center justify-center"><input type="checkbox" className="size-5" aria-label={`Chọn ${tx.note}, ${formatVND(tx.amount)}`} checked={on}
                onChange={() => setSelected(prev => on ? prev.filter(id => id !== tx.id) : [...prev, tx.id])} /></label>}
              <button type="button" data-pick={tx.note} onClick={() => allocate([tx.id])}
                className={`grid min-h-14 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-lg py-2 text-left hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${COLUMNS}`}>
                <span className="col-start-1 row-start-1 min-w-0 md:col-start-1">
                  <span className="block break-words text-sm font-semibold text-slate-900">{tx.note || "Không có mô tả"}</span>
                  {tx.categoryId !== root?.id && <span className="block break-words text-xs text-slate-500">{money.categories.find(c => c.id === tx.categoryId)?.name}</span>}
                </span>
                <span className="col-start-2 row-start-2 text-right text-xs tabular-nums text-slate-500 md:col-start-2 md:row-start-1 md:text-left">{fullDate(tx.date.slice(0, 10))}</span>
                <span className="col-start-1 row-start-2 flex min-w-0 items-center gap-1.5 text-xs text-slate-600 md:col-start-3 md:row-start-1"><WalletBrandLogo wallet={wallet} size="xs" /><span className="min-w-0 break-words">{walletName(tx.walletId)}</span></span>
                <span className={`${AMOUNT} col-start-2 row-start-1 text-right text-sm text-slate-900 md:col-start-4`}>{formatVND(tx.amount)}</span>
                <span className="col-span-2 col-start-1 row-start-3 flex min-w-0 flex-wrap items-center gap-1 md:col-span-1 md:col-start-5 md:row-start-1">
                  {row ? <Who row={row} kids={kids} /> : <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{root ? "Chung" : "Chưa phân bổ"}</span>}
                  {pickState(row) === "review" && <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-700">Cần đối soát</span>}
                </span>
              </button>
              {single && <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />}
            </li>;
          })}</ul>}
          {list.length > limit && <button type="button" className={SECONDARY + " mx-auto my-2 flex"} onClick={() => setLimit(n => n + 100)}>Xem thêm ({list.length - limit})</button>}
        </div>
        {!single && <Footer>
          <p className="min-w-0 flex-1 text-sm text-slate-600" data-selection aria-live="polite">
            <b className="text-slate-900">Đã chọn {picked.length}</b> · <b className={`${AMOUNT} text-(--fc-expense)`}>{formatVND(picked.reduce((s, t) => s + t.amount, 0))}</b>
            {hidden > 0 && <span className="block text-xs text-amber-700">Gồm {hidden} giao dịch đang bị bộ lọc ẩn</span>}
          </p>
          {picked.length > 0 && <button type="button" className={SECONDARY} onClick={() => setSelected([])}>Bỏ chọn</button>}
          <button type="button" className={PRIMARY} disabled={!picked.length} onClick={() => allocate(picked.map(t => t.id))}><SplitIcon size={16} />Phân bổ</button>
        </Footer>}
      </div>}
  </FamilyModal>;
}

const Footer = ({ children }: { children: ReactNode }) =>
  <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">{children}</div>;
