"use client";

import { useState, type FormEvent } from "react";
import { Tags, Target } from "lucide-react";
import type { Child } from "@/src/lib/family-care/familyCare";
import { childCategory, GROUPS, mapCategory, putFund, setChildCategory, type ExpenseDoc, type Group } from "@/src/lib/family-care/expenses";
import type { HealthEntry } from "@/src/lib/family-care/healthLog";
import type { ChildFinance, ChildFinanceData } from "@/src/lib/family-care/useChildFinance";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import AllocationFlow, { AllocationForm } from "./ExpenseAllocation";
import type { ExpenseDialog, ExpenseFilter } from "./ExpenseViews";
import { Empty, FamilyModal, Field, FIELD, FORM, FormFooter, PRIMARY, SECONDARY } from "./shared";

type Common = { data: FamilyCareData; finance: ChildFinance; kids: Child[]; images: Record<string, string>; entries: HealthEntry[]; filter: ExpenseFilter; today: string; onClose: () => void };
type Ready = Common & { doc: ExpenseDoc; money: ChildFinanceData; scope: string };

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
  if (dialog.type === "pick") return <AllocationFlow {...ready} draft={dialog} />;
  if (dialog.type === "allocate") return <FamilyModal title={doc.links.some(l => l.scope === scope && l.txId === dialog.txId) ? "Sửa phân bổ" : "Phân bổ chi phí cho con"} size="xl" onClose={props.onClose}>
    <AllocationForm key={dialog.txId} {...ready} txId={dialog.txId} draft={dialog} onDone={props.onClose} />
  </FamilyModal>;
  return dialog.type === "map" ? <Mapping {...ready} /> : <FundForm {...ready} />;
}
