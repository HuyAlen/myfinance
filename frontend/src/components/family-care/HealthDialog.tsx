"use client";

import { useState, type FormEvent } from "react";
import { HeartPulse, Trash2 } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import { useRecordCost } from "./costContext";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { useToast } from "@/src/components/ui/ToastProvider";
import { currentStamp, dateOf, instant, stamp, stampOf, timeOf } from "@/src/lib/family-care/stamp";
import {
  CONDITIONS, HEALTH_LIMITS, healthKey, healthProblem, METRICS, ofKind, SYMPTOMS, upsertHealth,
  type HealthEntry, type HealthKind, type Metric,
} from "@/src/lib/family-care/healthLog";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { chip, Choice, DANGER, DateField, Field, FIELD, FormFooter, parseNumber } from "./shared";

export type HealthDraft = { kind: HealthKind; childIds: string[]; entry?: HealthEntry; episodeId?: string; medicationId?: string; markDone?: boolean };

const TITLES: Record<HealthKind, string> = {
  growth: "Đo tăng trưởng", log: "Ghi nhận sức khỏe", episode: "Đợt bệnh",
  visit: "Lịch sử khám", medication: "Đơn thuốc", intake: "Thuốc đã dùng", vaccine: "Tiêm chủng",
};
const NEW_EPISODE = "new";
type Fields = Record<string, string>;
const initial = (e: HealthEntry | undefined): Fields => {
  if (!e) return {};
  return Object.fromEntries(Object.entries(e).map(([key, value]) => [key, value === null ? "" : String(value)]));
};

export default function HealthDialog({ draft, data, entries, onClose }: { draft: HealthDraft; data: FamilyCareData; entries: HealthEntry[]; onClose: () => void }) {
  const library = data.library!;
  const { kind, entry } = draft;
  const nowStamp = stampOf(new Date());
  const today = dateOf(nowStamp);
  const [childIds, setChildIds] = useState(draft.childIds);
  const [fields, setFields] = useState<Fields>(() => ({
    ...initial(entry),
    date: entry ? dateOf(entry.at) : today,
    // An appointment hour is optional: never prefill it with the current time.
    time: kind === "vaccine" ? (entry?.kind === "vaccine" ? entry.time : "") : entry ? timeOf(entry.at) : timeOf(nowStamp),
    episodeId: entry && "episodeId" in entry ? entry.episodeId : draft.episodeId ?? "",
    medicationId: entry?.kind === "intake" ? entry.medicationId : draft.medicationId ?? "",
    ...(draft.markDone && entry?.kind === "vaccine" && !entry.doneDate ? { doneDate: today } : {}),
  }));
  const [perChild, setPerChild] = useState<Record<string, Fields>>(() => entry?.kind === "growth" ? { [entry.childId]: initial(entry) } : {});
  const [separate, setSeparate] = useState(false);
  const [symptoms, setSymptoms] = useState<string[]>(entry?.kind === "log" ? entry.symptoms : []);
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});
  // Stable ids for the life of the form: saving twice replaces instead of adding.
  const [ids] = useState(() => new Map<string, string>());
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);
  const toast = useToast();
  const recordCost = useRecordCost();
  const hasCost = kind === "vaccine" || kind === "visit" || kind === "medication";
  const cost = hasCost && Number(fields.cost) > 0 ? { cost: Number(fields.cost) } : {};

  const several = (kind === "growth" || kind === "vaccine") && !entry;
  const children = library.children.filter(c => !c.archived || draft.childIds.includes(c.id));
  const chosen = children.filter(c => childIds.includes(c.id));
  const childId = childIds[0] ?? "";
  const episodes = ofKind(entries, "episode").filter(e => e.childId === childId && (!e.closed || e.id === fields.episodeId));
  const medications = ofKind(entries, "medication").filter(m => m.childId === childId);
  const value = (name: string) => fields[name] ?? "";
  const set = (name: string, next: string) => { setFields(prev => ({ ...prev, [name]: next })); setProblem(null); };
  const setValid = (name: string) => (ok: boolean) => setInvalid(prev => prev[name] === !ok ? prev : { ...prev, [name]: !ok });
  const toggleChild = (id: string) => {
    setProblem(null);
    setChildIds(prev => !several ? [id] : prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    // An episode or prescription belongs to one child.
    if (!several) setFields(prev => ({ ...prev, episodeId: "", medicationId: "" }));
  };
  const idFor = (key: string) => {
    if (!ids.has(key)) ids.set(key, crypto.randomUUID());
    return ids.get(key)!;
  };
  const text = (name: string, label: string, max: number, rows = 0) => <Field label={label}>
    {rows ? <textarea className={FIELD} rows={rows} maxLength={max} value={value(name)} onChange={e => set(name, e.target.value)} />
      : <input className={FIELD} maxLength={max} value={value(name)} onChange={e => set(name, e.target.value)} />}
  </Field>;

  function build(): HealthEntry[] {
    if (!childIds.length) throw new Error("Chọn bé.");
    if (Object.values(invalid).some(Boolean) || (kind !== "vaccine" && !value("date"))) throw new Error("Kiểm tra lại ngày.");
    const timed = kind === "growth" || kind === "log" || kind === "intake";
    if (timed && !value("time")) throw new Error("Nhập giờ.");
    const at = kind === "vaccine" ? nowStamp : stamp(value("date"), timed ? value("time") : "00:00");
    const trimmed = (name: string) => value(name).trim();
    const base = { id: entry?.id ?? idFor(childId), childId, at, note: trimmed("note") };

    if (kind === "vaccine") {
      if (!trimmed("name")) throw new Error("Nhập tên vắc xin.");
      return childIds.map(id => {
        const own = separate && childIds.length > 1 ? perChild[id] ?? {} : fields;
        const dueDate = own.dueDate ?? "", doneDate = own.doneDate ?? "";
        const name = library.children.find(c => c.id === id)?.nickname ?? "bé";
        if (!dueDate && !doneDate) throw new Error(`Nhập ngày hẹn hoặc ngày đã tiêm cho ${name}.`);
        if (doneDate > today) throw new Error("Ngày đã tiêm không thể ở tương lai.");
        return { id: entry?.id ?? idFor(id), childId: id, at: entry?.at ?? nowStamp, note: trimmed("note"), kind, name: trimmed("name"), dose: trimmed("dose"), place: trimmed("place"), dueDate, time: dueDate ? value("time") : "", doneDate, ...cost };
      });
    }
    if (kind === "growth") {
      const records = childIds.flatMap(id => {
        const own = perChild[id] ?? {};
        const measured = Object.fromEntries(METRICS.map(([key]) => { const [min, max] = HEALTH_LIMITS[key]; return [key, parseNumber(own[key] ?? "", min, max)]; })) as Record<Metric, number | null>;
        const name = library.children.find(c => c.id === id)?.nickname ?? "bé";
        const note = (own.note ?? "").trim();
        if (METRICS.every(([key]) => measured[key] === null)) {
          if (childIds.length > 1 && !note) return [];
          throw new Error(`Nhập ít nhất một chỉ số cho ${name}.`);
        }
        return [{ ...base, id: entry?.id ?? idFor(id), childId: id, kind, note, ...measured }];
      });
      if (!records.length) throw new Error("Nhập ít nhất một chỉ số.");
      return records;
    }
    if (kind === "episode") {
      if (!trimmed("title")) throw new Error("Đặt tên cho đợt bệnh.");
      return [{ ...base, kind, title: trimmed("title"), closed: value("closed") === "true" }];
    }
    if (kind === "medication") {
      if (!trimmed("name")) throw new Error("Nhập tên thuốc.");
      if (value("startDate") && value("endDate") && value("startDate") > value("endDate")) throw new Error("Ngày kết thúc phải sau ngày bắt đầu.");
      return [{ ...base, kind, name: trimmed("name"), instructions: trimmed("instructions"), startDate: value("startDate"), endDate: value("endDate"), prescriber: trimmed("prescriber"), ...cost }];
    }
    if (kind === "intake") {
      const prescribed = medications.find(m => m.id === value("medicationId"));
      const name = prescribed?.name ?? (entry?.kind === "intake" && value("medicationId") === entry.medicationId ? entry.name : trimmed("name"));
      if (!name) throw new Error("Chọn đơn thuốc hoặc nhập tên thuốc.");
      return [{ ...base, kind, medicationId: value("medicationId"), name, amount: trimmed("amount") }];
    }
    let episodeId = value("episodeId");
    const created: HealthEntry[] = [];
    if (episodeId === NEW_EPISODE) {
      if (!trimmed("newEpisode")) throw new Error("Đặt tên cho đợt bệnh mới.");
      episodeId = idFor("episode");
      created.push({ id: episodeId, childId, at, note: "", kind: "episode", title: trimmed("newEpisode"), closed: false });
    }
    if (kind === "visit") {
      if (!trimmed("place") && !trimmed("reason")) throw new Error("Nhập cơ sở khám hoặc lý do khám.");
      return [...created, { ...base, kind, place: trimmed("place"), doctor: trimmed("doctor"), reason: trimmed("reason"), conclusion: trimmed("conclusion"), advice: trimmed("advice"), followUp: value("followUp"), episodeId, ...cost }];
    }
    const temperature = parseNumber(value("temperature"), ...HEALTH_LIMITS.temperature);
    if (!symptoms.length && temperature === null && !base.note && !value("condition")) throw new Error("Nhập triệu chứng, nhiệt độ hoặc ghi chú.");
    return [...created, { ...base, kind: "log", symptoms, other: symptoms.includes("other") ? trimmed("other") : "", temperature, condition: value("condition") as "", episodeId }];
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    let incoming: HealthEntry[];
    try { incoming = build(); } catch (e) { return setProblem(e instanceof Error ? e.message : "Dữ liệu chưa hợp lệ."); }
    const early = healthProblem(entries, incoming, instant(currentStamp()));
    if (early) return setProblem(early);
    let blocked: string | null = null;
    const saved = await data.updateHealth([...incoming.map(healthKey), ...(entry ? [healthKey(entry)] : [])], current => {
      blocked = healthProblem(current, incoming, instant(currentStamp()));
      return blocked ? current : upsertHealth(current, incoming);
    });
    if (blocked) return setProblem(blocked);
    if (saved) { toast.success("Đã lưu hồ sơ sức khỏe."); onClose(); }
  }
  const remove = () => setConfirm({
    title: "Xóa bản ghi?", confirmText: "Xóa", variant: "danger",
    description: kind === "episode" ? "Các ghi nhận trong đợt vẫn được giữ, chỉ không còn được nhóm." : kind === "medication" ? "Các lần dùng thuốc đã ghi nhận vẫn được giữ." : "Bản ghi này sẽ bị xóa.",
    onConfirm: async () => { if (await data.updateHealth([healthKey(entry!)], current => current.filter(e => e.id !== entry!.id))) onClose(); },
  });

  const episodePicker = (kind === "log" || kind === "visit") && <>
    <Field label="Đợt bệnh"><select className={FIELD} value={value("episodeId")} onChange={e => set("episodeId", e.target.value)}>
      <option value="">Không gắn vào đợt nào</option>
      {episodes.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
      <option value={NEW_EPISODE}>+ Đợt mới…</option>
    </select></Field>
    {value("episodeId") === NEW_EPISODE && text("newEpisode", "Tên đợt bệnh mới", 80)}
  </>;

  return <>
    <AppModal open title={`${entry ? "Sửa" : "Thêm"}: ${TITLES[kind]}`} onClose={onClose} icon={<HeartPulse size={20} />}>
      <form className="grid grid-cols-1 gap-4 p-4 sm:p-6 [&_input]:scroll-mb-28 [&_textarea]:scroll-mb-28" onSubmit={submit} noValidate>
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold text-slate-700">Bé</legend>
          <div className="flex flex-wrap gap-2">{children.map(child => <button key={child.id} type="button" className={chip(childIds.includes(child.id))} aria-pressed={childIds.includes(child.id)} onClick={() => toggleChild(child.id)}>{child.nickname}</button>)}</div>
        </fieldset>

        {kind === "intake" && <>
          <Field label="Đơn thuốc đã lưu"><select className={FIELD} value={value("medicationId")} onChange={e => set("medicationId", e.target.value)}>
            <option value="">Không chọn đơn</option>
            {medications.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></Field>
          {medications.find(m => m.id === value("medicationId"))?.instructions && <p className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 p-2 text-xs text-slate-600">Hướng dẫn theo đơn: {medications.find(m => m.id === value("medicationId"))!.instructions}</p>}
          {!value("medicationId") && text("name", "Tên thuốc", 80)}
          {text("amount", "Lượng đã dùng (ghi theo thực tế)", 60)}
        </>}
        {kind === "medication" && <>
          {text("name", "Tên thuốc", 80)}
          {text("instructions", "Hướng dẫn sử dụng theo đơn", 1000, 3)}
          {text("prescriber", "Người kê đơn (không bắt buộc)", 80)}
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[380px]:grid-cols-2">
            <DateField id="health-start" label="Ngày bắt đầu" value={value("startDate")} onChange={v => set("startDate", v)} onValid={setValid("startDate")} />
            <DateField id="health-end" label="Ngày kết thúc" value={value("endDate")} onChange={v => set("endDate", v)} onValid={setValid("endDate")} />
          </div>
          <p className="text-xs text-slate-500">Để trống nếu bác sĩ chưa chỉ định. Lưu đơn không đánh dấu là đã dùng thuốc.</p>
        </>}
        {kind === "episode" && <>
          {text("title", "Tên đợt bệnh", 80)}
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={value("closed") === "true"} onChange={e => set("closed", String(e.target.checked))} />Đợt này đã kết thúc</label>
        </>}

        {kind === "vaccine" && <>
          {text("name", "Tên vắc xin", 80)}
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[380px]:grid-cols-2">{text("dose", "Mũi số (không bắt buộc)", 40)}{text("place", "Cơ sở tiêm (không bắt buộc)", 120)}</div>
          {several && chosen.length > 1 && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={separate}
            onChange={e => { setSeparate(e.target.checked); if (e.target.checked) setPerChild(Object.fromEntries(chosen.map(c => [c.id, { dueDate: value("dueDate"), doneDate: value("doneDate") }]))); }} />Ngày khác nhau cho từng bé</label>}
          {separate && chosen.length > 1 ? chosen.map(child => <fieldset key={child.id} className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-slate-200 p-3 min-[460px]:grid-cols-2" data-vaccine-child={child.id}>
            <legend className="px-1 text-sm font-bold text-slate-900">{child.nickname}</legend>
            {([["dueDate", "Ngày hẹn", undefined], ["doneDate", "Ngày đã tiêm", today]] as const).map(([name, label, max]) => <DateField key={name} id={`health-${name}-${child.id}`} label={label} max={max} value={perChild[child.id]?.[name] ?? ""}
              onChange={v => { setPerChild(prev => ({ ...prev, [child.id]: { ...prev[child.id], [name]: v } })); setProblem(null); }} onValid={setValid(name + child.id)} />)}
          </fieldset>) : <div className="grid min-w-0 grid-cols-1 gap-3 min-[460px]:grid-cols-2">
            <DateField id="health-due" label="Ngày hẹn" value={value("dueDate")} onChange={v => set("dueDate", v)} onValid={setValid("dueDate")} />
            <DateField id="health-done" label="Ngày đã tiêm" value={value("doneDate")} onChange={v => set("doneDate", v)} onValid={setValid("doneDate")} max={today} />
          </div>}
          <Field label="Giờ hẹn (không bắt buộc)"><input type="time" className={FIELD} value={value("time")} onChange={e => set("time", e.target.value)} /></Field>
          <p className="text-xs text-slate-500">Chỉ ghi theo lịch của bác sĩ hoặc cơ sở tiêm. Ứng dụng không tự đánh dấu đã tiêm và không gợi ý lịch hay loại vắc xin.</p>
        </>}

        {kind !== "medication" && kind !== "vaccine" && <div className="grid min-w-0 grid-cols-1 gap-3 min-[460px]:grid-cols-[minmax(0,1fr)_9rem]">
          <DateField id="health-date" label={kind === "visit" ? "Ngày khám" : kind === "episode" ? "Bắt đầu từ ngày" : "Ngày"} value={value("date")} onChange={v => set("date", v)} onValid={setValid("date")} max={today} />
          {(kind === "growth" || kind === "log" || kind === "intake") && <Field label="Giờ"><input type="time" className={FIELD} value={value("time")} onChange={e => set("time", e.target.value)} /></Field>}
        </div>}

        {several && kind === "growth" && chosen.length > 1 && <p className="text-xs text-slate-500">Bé để trống sẽ không được ghi nhận.</p>}
        {kind === "growth" && chosen.map(child => <fieldset key={child.id} className="grid min-w-0 gap-3 rounded-2xl border border-slate-200 p-3" data-growth-child={child.id}>
          <legend className="px-1 text-sm font-bold text-slate-900">{child.nickname}</legend>
          <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
            {METRICS.map(([key, label, unit]) => <Field key={key} label={label}>
              <span className="flex min-w-0 items-center gap-1.5">
                <input className={FIELD} inputMode="decimal" aria-label={`${label} (${unit})`} value={perChild[child.id]?.[key] ?? ""} onChange={e => { setPerChild(prev => ({ ...prev, [child.id]: { ...prev[child.id], [key]: e.target.value } })); setProblem(null); }} />
                <span className="shrink-0 text-sm font-bold text-slate-500">{unit}</span>
              </span>
            </Field>)}
          </div>
          <Field label="Ghi chú"><input className={FIELD} maxLength={500} value={perChild[child.id]?.note ?? ""} onChange={e => setPerChild(prev => ({ ...prev, [child.id]: { ...prev[child.id], note: e.target.value } }))} /></Field>
        </fieldset>)}

        {kind === "log" && <>
          <div className="grid min-w-0 gap-1.5"><p className="text-sm font-semibold text-slate-700">Triệu chứng quan sát được</p>
            <Choice label="Triệu chứng" options={SYMPTOMS} selected={symptoms} onPick={key => { setProblem(null); setSymptoms(prev => prev.includes(key) ? prev.filter(s => s !== key) : [...prev, key]); }} />
          </div>
          {symptoms.includes("other") && text("other", "Triệu chứng khác", 200)}
          <Field label="Nhiệt độ đo được"><span className="flex min-w-0 items-center gap-1.5">
            <input className={FIELD} inputMode="decimal" aria-label="Nhiệt độ đo được (°C)" value={value("temperature")} onChange={e => set("temperature", e.target.value)} />
            <span className="shrink-0 text-sm font-bold text-slate-500">°C</span>
          </span></Field>
          <div className="grid min-w-0 gap-1.5"><p className="text-sm font-semibold text-slate-700">Tình trạng phụ huynh ghi nhận</p>
            <Choice label="Tình trạng" options={CONDITIONS} selected={value("condition")} onPick={key => set("condition", value("condition") === key ? "" : key)} />
          </div>
        </>}

        {kind === "visit" && <>
          {text("place", "Cơ sở khám bệnh", 120)}
          {text("doctor", "Bác sĩ (không bắt buộc)", 80)}
          {text("reason", "Lý do khám", 500, 2)}
          {text("conclusion", "Kết luận do bác sĩ cung cấp", 1000, 3)}
          {text("advice", "Dặn dò", 1000, 3)}
          <DateField id="health-follow" label="Ngày tái khám (nếu có)" value={value("followUp")} onChange={v => set("followUp", v)} onValid={setValid("followUp")} />
        </>}
        {episodePicker}
        {kind !== "growth" && text("note", kind === "log" ? "Ghi chú diễn biến" : kind === "vaccine" ? "Ghi chú, phản ứng bạn quan sát" : "Ghi chú", 2000, 2)}

        {hasCost && <CurrencyInput label={kind === "vaccine" && !value("doneDate") ? "Chi phí dự kiến (không bắt buộc)" : "Chi phí ghi tay (không bắt buộc)"} value={value("cost")} onChange={v => set("cost", v.slice(0, 12))} />}
        {hasCost && <p className="-mt-2 text-xs text-slate-500">Số ghi tay không được tính vào chi phí thực tế cho đến khi liên kết với giao dịch.</p>}
        {hasCost && entry && recordCost?.panel(entry, onClose)}

        {entry && <button type="button" className={DANGER + " justify-self-start"} disabled={data.saving} onClick={remove}><Trash2 size={16} />Xóa bản ghi</button>}
        <FormFooter error={problem ?? data.error} saving={data.saving} onClose={onClose} />
      </form>
    </AppModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}
