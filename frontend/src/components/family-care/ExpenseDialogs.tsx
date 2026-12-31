"use client";

import { isConsult } from "@/src/lib/family-care/vaccination";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link2, Tags, Target } from "lucide-react";
import { CategoryIcon } from "@/src/components/categories/CategoryIcon";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import { useToast } from "@/src/components/ui/ToastProvider";
import { WalletBrandLogo } from "@/src/components/wallets/WalletBrandLogo";
import { fullDate, type Child } from "@/src/lib/family-care/familyCare";
import {
  childCategory, computeShares, GROUPS, isLinkable, linkProblem, mapCategory, MODES, putFund, putLink, resetAllocation, setChildCategory,
  wholeDong, type ExpenseDoc, type ExpenseLink, type Group, type Mode, type Refund,
} from "@/src/lib/family-care/expenses";
import type { HealthEntry } from "@/src/lib/family-care/healthLog";
import type { ChildFinance, ChildFinanceData } from "@/src/lib/family-care/useChildFinance";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { formatVND } from "@/src/services/finance/financeCalculations";
import type { Transaction } from "@/src/types/finance";
import type { ExpenseDialog, OpenExpense } from "./ExpenseViews";
import { chip, ChildPicker, Empty, FamilyModal, Field, FIELD, FORM, FormFooter, LABEL, PRIMARY, SECONDARY } from "./shared";

type Common = { data: FamilyCareData; finance: ChildFinance; kids: Child[]; entries: HealthEntry[]; open: OpenExpense; onClose: () => void };
type Ready = Common & { doc: ExpenseDoc; money: ChildFinanceData; scope: string };

function TxLine({ tx, money, extra }: { tx: Transaction; money: ChildFinanceData; extra?: ReactNode }) {
  const category = money.categories.find(c => c.id === tx.categoryId), wallet = money.wallets.find(w => w.id === tx.walletId);
  return <span className="flex w-full min-w-0 items-center gap-2 text-left">
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><CategoryIcon category={category} size="inline" /></span>
    <span className="min-w-0 flex-1">
      <span className="block break-words text-sm font-bold text-slate-900">{tx.note}</span>
      <span className="flex min-w-0 items-center gap-1 text-xs text-slate-500"><WalletBrandLogo wallet={wallet} size="inline" /><span className="truncate">{fullDate(tx.date.slice(0, 10))} · {category?.name ?? "Danh mục"} · {wallet?.name ?? "Ví"}</span></span>
      {extra}
    </span>
    <span className="shrink-0 text-sm font-extrabold tabular-nums text-slate-900">{formatVND(tx.amount)}</span>
  </span>;
}

function Picker({ draft, doc, money, scope, open, onClose }: Ready & { draft: Extract<ExpenseDialog, { type: "pick" }> }) {
  const [query, setQuery] = useState("");
  const root = childCategory(doc, scope, money.categories);
  // A health record may be paid by any expense; allocation only concerns child spending.
  const onlyChild = Boolean(root) && !draft.recordId;
  const [limit, setLimit] = useState(30);
  const linked = new Set(doc.links.filter(l => l.scope === scope).map(l => l.txId));
  const needle = query.trim().toLocaleLowerCase("vi");
  const list = money.transactions.filter(t => isLinkable(t, money.categories)
    // A health record may join an invoice that is already linked.
    && (onlyChild ? t.categoryId === root!.id : draft.recordId || !linked.has(t.id))
    && (!needle || [t.note, money.categories.find(c => c.id === t.categoryId)?.name ?? "", String(t.amount), t.date].join(" ").toLocaleLowerCase("vi").includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  return <FamilyModal title="Chọn giao dịch chi tiêu" size="lg" onClose={onClose} icon={<Link2 size={18} />}>
    <div className="grid grid-cols-1 gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-picker>
      <input className={FIELD} type="search" aria-label="Tìm trong giao dịch" placeholder="Tìm mô tả, danh mục, số tiền, ngày" value={query} onChange={e => setQuery(e.target.value)} />
      {root && draft.recordId && <p className="text-xs text-slate-500">Chỉ giao dịch thuộc danh mục {root.name} được tính vào chi phí của con.</p>}
      {!list.length ? <Empty title="Không có giao dịch chi tiêu phù hợp" /> : <ul className="grid grid-cols-1 gap-2">{list.slice(0, limit).map(tx => <li key={tx.id} className="min-w-0">
        <button type="button" className="w-full rounded-2xl border border-slate-200 p-2.5 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500" data-pick={tx.note}
          onClick={() => open({ type: "allocate", txId: tx.id, childId: draft.childId, recordId: draft.recordId })}>
          <TxLine tx={tx} money={money} extra={linked.has(tx.id) ? <span className="text-xs font-semibold text-blue-700">Đã phân bổ</span> : undefined} />
        </button>
      </li>)}</ul>}
      {list.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 60)}>Xem thêm ({list.length - limit})</button>}
    </div>
  </FamilyModal>;
}

const digits = (n: number) => n > 0 ? String(Math.round(n)) : "";
const recordLabel = (e: HealthEntry) => e.kind === "vaccine" ? `${isConsult(e) ? "" : "Tiêm "}${e.name}${e.dose ? " " + e.dose : ""}` : e.kind === "visit" ? `Khám ${e.place || e.reason}` : e.kind === "medication" ? `Thuốc ${e.name}` : "";

function Allocation({ draft, data, doc, money, scope, kids, entries, onClose }: Ready & { draft: Extract<ExpenseDialog, { type: "allocate" }> }) {
  const toast = useToast();
  const tx = money.transactions.find(t => t.id === draft.txId);
  const current = doc.links.find(l => l.scope === scope && l.txId === draft.txId);
  // In the child category the whole amount is child spending; there is no part to enter.
  const whole = Boolean(tx) && tx!.categoryId === childCategory(doc, scope, money.categories)?.id;
  const preset = current ? current.kids : draft.childId ? [draft.childId] : [];
  const [portion, setPortion] = useState(() => digits(current && tx ? Math.min(current.portion, wholeDong(tx)) : tx?.amount ?? 0));
  const [mode, setMode] = useState<Mode>(current?.mode ?? (draft.childId ? "equal" : "shared"));
  const [chosen, setChosen] = useState<string[]>(preset);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries((current?.values ?? []).map((v, i) => [current!.kids[i], String(v)])));
  const [group, setGroup] = useState<Group | "">(current?.group ?? "");
  const [records, setRecords] = useState<string[]>(() => [...new Set([...current?.records ?? [], ...draft.recordId ? [draft.recordId] : []])]);
  const [refunds, setRefunds] = useState<Refund[]>(current?.refunds ?? []);
  const [problem, setProblem] = useState<string | null>(null);

  if (!tx) return <FamilyModal title="Phân bổ chi phí" onClose={onClose} icon={<Link2 size={18} />}>
    <div className="grid gap-3 p-4 sm:p-6"><Empty title="Không tìm thấy giao dịch" /><button type="button" className={SECONDARY} onClick={onClose}>Đóng</button></div>
  </FamilyModal>;

  const children = kids.filter(c => !c.archived || preset.includes(c.id));
  const selected = mode === "shared" ? [] : chosen.filter(id => kids.some(c => c.id === id));
  const link: ExpenseLink = {
    scope, txId: tx.id, base: wholeDong(tx), portion: whole ? wholeDong(tx) : Number(portion) || 0, mode, kids: selected, group, records, refunds,
    values: mode === "amount" || mode === "percent" ? selected.map(id => Number((values[id] ?? "").replace(",", ".")) || 0) : [],
  };
  const preview = computeShares(link);
  const costed = entries.filter(e => (e.kind === "vaccine" || e.kind === "visit" || e.kind === "medication") && (!selected.length || selected.includes(e.childId) || records.includes(e.id)));
  const incomes = money.transactions.filter(t => t.type === "income" && !refunds.some(r => r.txId === t.id) && t.date >= tx.date.slice(0, 10))
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 50);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { setProblem(null); set(v); };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const early = linkProblem(doc, link, money.transactions, money.categories);
    if (early) return setProblem(early);
    let blocked: string | null = null;
    const saved = await data.updateExpenses(latest => {
      blocked = linkProblem(latest, link, money.transactions, money.categories);
      return blocked ? latest : putLink(latest, link);
    });
    if (blocked) return setProblem(blocked);
    if (saved) { toast.success("Đã lưu phân bổ chi phí."); onClose(); }
  }

  return <FamilyModal title={current ? "Sửa phân bổ" : "Phân bổ chi phí"} size="lg" onClose={onClose} icon={<Link2 size={18} />}>
    <form className={FORM} onSubmit={submit} noValidate data-allocation>
      <div className="rounded-2xl border border-slate-200 p-2.5"><TxLine tx={tx} money={money} /></div>
      {current && current.base !== wholeDong(tx) && <p className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm text-amber-800">Số tiền đã đổi từ {formatVND(current.base)} thành {formatVND(tx.amount)}. Kiểm tra lại rồi lưu.</p>}
      {!whole && <CurrencyInput label="Số tiền dành cho con" value={portion} onChange={edit(v => setPortion(v.slice(0, 13)))} />}
      <div className="grid gap-1.5"><p className={LABEL}>Cách phân bổ</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Cách phân bổ">{MODES.map(([key, label]) => <button key={key} type="button" className={chip(mode === key)} aria-pressed={mode === key} onClick={() => edit(setMode)(key)}>{label}</button>)}</div>
      </div>
      {mode !== "shared" && <ChildPicker groupLabel="Chọn bé" kids={children} selected={chosen}
        onToggle={id => edit(setChosen)(chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id])} />}
      {(mode === "amount" || mode === "percent") && selected.map(id => {
        const name = kids.find(c => c.id === id)!.nickname;
        return mode === "amount" ? <CurrencyInput key={id} label={`Số tiền cho ${name}`} value={values[id] ?? ""} onChange={edit(v => setValues(prev => ({ ...prev, [id]: v.slice(0, 13) })))} />
          : <Field key={id} label={`Tỷ lệ cho ${name} (%)`}><input className={FIELD} inputMode="decimal" value={values[id] ?? ""} onChange={e => edit(setValues)({ ...values, [id]: e.target.value.slice(0, 6) })} /></Field>;
      })}
      <dl className="grid gap-1 rounded-2xl bg-slate-50 p-3 text-sm" data-preview aria-live="polite">
        {preview.shares.map(s => <div key={s.childId} className="flex justify-between gap-2"><dt className="font-semibold text-slate-700">{kids.find(c => c.id === s.childId)?.nickname}</dt><dd className="tabular-nums text-slate-900">{formatVND(s.amount)}</dd></div>)}
        <div className="flex justify-between gap-2"><dt className="font-semibold text-slate-700">Chung, chưa phân bổ</dt><dd className={`tabular-nums ${preview.shared < 0 ? "font-bold text-rose-700" : "text-slate-900"}`}>{formatVND(preview.shared)}</dd></div>
        {link.portion < tx.amount && <div className="flex justify-between gap-2"><dt className="text-slate-500">Không tính cho con</dt><dd className="tabular-nums text-slate-500">{formatVND(tx.amount - link.portion)}</dd></div>}
      </dl>
      <Field label="Nhóm chi"><select className={FIELD} value={group} onChange={e => edit(setGroup)(e.target.value as Group | "")}>
        <option value="">Theo danh mục của giao dịch</option>{GROUPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>
      {costed.length > 0 && <details className="rounded-2xl border border-slate-200 p-3" open={records.length > 0}>
        <summary className="flex min-h-11 items-center text-sm font-semibold text-slate-700">Hồ sơ y tế được thanh toán ({records.length})</summary>
        <div className="grid gap-1">{costed.map(e => <label key={e.id} className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-5 shrink-0" checked={records.includes(e.id)} onChange={() => edit(setRecords)(records.includes(e.id) ? records.filter(id => id !== e.id) : [...records, e.id])} />
          <span className="min-w-0 break-words">{kids.find(c => c.id === e.childId)?.nickname} · {recordLabel(e)}</span></label>)}</div>
      </details>}
      <details className="rounded-2xl border border-slate-200 p-3" open={refunds.length > 0}>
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
      {current && (!whole || current.mode !== "shared") && <button type="button" className={SECONDARY + " justify-self-start"} disabled={data.saving} onClick={async () => { if (await data.updateExpenses(d => resetAllocation(d, scope, tx.id))) onClose(); }}>{whole ? "Đặt về chi phí chung" : "Bỏ phân bổ (giữ giao dịch)"}</button>}
      <FormFooter error={problem ?? data.error} saving={data.saving} onClose={onClose} />
    </form>
  </FamilyModal>;
}

function Mapping({ data, doc, money, scope, onClose }: Ready) {
  const categories = money.categories.filter(c => c.type === "expense").sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const root = childCategory(doc, scope, money.categories);
  return <FamilyModal title="Danh mục chi của con" size="lg" onClose={onClose} icon={<Tags size={18} />}>
    <div className="grid gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-mapping>
      <Field label="Danh mục chi của con"><select className={FIELD} disabled={data.saving} value={root?.id ?? ""}
        onChange={e => { const id = e.target.value; if (id) void data.updateExpenses(d => setChildCategory(d, scope, id)); }}>
        {!root && <option value="">Chọn danh mục…</option>}
        {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select></Field>
      <p className="text-xs text-slate-500">Mọi giao dịch chi thuộc danh mục này được tự tính cho con. Đổi tên danh mục không ảnh hưởng; ứng dụng không tạo hay sửa danh mục.</p>
      {!categories.length && <Empty title="Chưa có danh mục chi" />}
      {root && <Field label="Nhóm chi trên biểu đồ"><select className={FIELD} disabled={data.saving} value={doc.categories.find(c => c.scope === scope && c.id === root.id)?.group ?? ""}
        onChange={e => { const group = e.target.value as Group | ""; void data.updateExpenses(d => mapCategory(d, scope, root.id, group)); }}>
        <option value="">Chưa phân nhóm</option>{GROUPS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>}
      {data.error && <p role="alert" className="text-sm font-semibold text-rose-700">{data.error}</p>}
      <button type="button" className={PRIMARY + " justify-self-end"} onClick={onClose}>Xong</button>
    </div>
  </FamilyModal>;
}

function FundForm({ data, doc, money, scope, kids, onClose }: Ready) {
  const [source, setSource] = useState("");
  const [childId, setChildId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const taken = new Set(doc.funds.filter(f => f.scope === scope).map(f => `${f.kind}:${f.id}`));
  const goals = money.goals.filter(g => !taken.has(`goal:${g.id}`)), savings = money.savings.filter(s => !taken.has(`saving:${s.id}`));
  async function submit(event: FormEvent) {
    event.preventDefault();
    const [kind, ...rest] = source.split(":");
    if (kind !== "goal" && kind !== "saving") return setProblem("Chọn mục tiêu hoặc khoản tiết kiệm.");
    if (await data.updateExpenses(d => putFund(d, { scope, kind, id: rest.join(":"), childId }))) onClose();
  }
  return <FamilyModal title="Gắn quỹ cho con" onClose={onClose} icon={<Target size={18} />}>
    <form className={FORM} onSubmit={submit} noValidate>
      <Field label="Mục tiêu hoặc tiết kiệm đã có"><select className={FIELD} value={source} onChange={e => { setSource(e.target.value); setProblem(null); }}>
        <option value="">Chọn…</option>
        {goals.length > 0 && <optgroup label="Mục tiêu">{goals.map(g => <option key={g.id} value={`goal:${g.id}`}>{g.name}</option>)}</optgroup>}
        {savings.length > 0 && <optgroup label="Tiết kiệm">{savings.map(s => <option key={s.id} value={`saving:${s.id}`}>{s.name}</option>)}</optgroup>}
      </select></Field>
      <Field label="Dành cho"><select className={FIELD} value={childId} onChange={e => setChildId(e.target.value)}>
        <option value="">Chung cho các bé</option>{kids.filter(c => !c.archived).map(c => <option key={c.id} value={c.id}>{c.nickname}</option>)}
      </select></Field>
      <p className="text-xs text-slate-500">Chỉ để theo dõi. Không nạp, rút hay chuyển tiền.</p>
      <FormFooter error={problem ?? data.error} saving={data.saving} onClose={onClose} />
    </form>
  </FamilyModal>;
}

export default function ExpenseDialogs({ dialog, ...props }: Common & { dialog: ExpenseDialog }) {
  const doc = props.data.expenses, money = props.finance.data, scope = props.finance.scope;
  if (!doc || !money || !scope) return <FamilyModal title="Chi phí cho con" onClose={props.onClose}>
    <div className="grid gap-3 p-4 sm:p-6">
      <p role="status" className="text-sm text-slate-600">{props.data.expensesError || props.finance.error ? "Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại." : "Đang tải dữ liệu…"}</p>
      {props.finance.error && <button type="button" className={SECONDARY} onClick={props.finance.refresh}>Thử lại</button>}
      <button type="button" className={SECONDARY} onClick={props.onClose}>Đóng</button>
    </div>
  </FamilyModal>;
  const ready = { ...props, doc, money, scope };
  if (dialog.type === "pick") return <Picker {...ready} draft={dialog} />;
  if (dialog.type === "allocate") return <Allocation key={dialog.txId} {...ready} draft={dialog} />;
  return dialog.type === "map" ? <Mapping {...ready} /> : <FundForm {...ready} />;
}
