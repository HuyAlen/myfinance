"use client";

import { useState, type FormEvent } from "react";
import { HeartPulse, Trash2 } from "lucide-react";
import { CurrencyInput } from "@/src/components/ui/CurrencyInput";
import { useRecordCost } from "./costContext";
import ConfirmDialog, { type PendingConfirm } from "@/src/components/ui/ConfirmDialog";
import { useToast } from "@/src/components/ui/ToastProvider";
import { currentStamp, dateOf, instant, stamp, stampOf, timeOf } from "@/src/lib/family-care/stamp";
import {
  CONDITIONS, HEALTH_LIMITS, healthKey, healthProblem, METRICS, ofKind, SYMPTOMS, upsertHealth,
  type HealthEntry, type HealthKind, type Metric,
} from "@/src/lib/family-care/healthLog";
import { isConsult } from "@/src/lib/family-care/vaccination";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { CHILD_TONES, ChildPicker, Choice, DANGER, DateField, FamilyModal, Field, FIELD, FORM, FormFooter, LABEL, LINK, parseNumber, SECONDARY, UnitInput } from "./shared";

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
  const [ownNotes, setOwnNotes] = useState(false);
  const [noted, setNoted] = useState<string[]>([]);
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
  const consult = fields.consult ? fields.consult === "true" : isConsult({ name: fields.name ?? "" });
  const notesPerChild = ownNotes && several && chosen.length > 1;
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
  const text = (name: string, label: string, max: number, rows = 0, mark?: "required" | "optional") => <Field label={label} required={mark === "required"} optional={mark === "optional"}>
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
      if (!trimmed("name")) throw new Error(consult ? "Nhập nội dung tư vấn." : "Nhập tên vắc xin.");
      return childIds.map(id => {
        const own = separate && childIds.length > 1 ? perChild[id] ?? {} : fields;
        const dueDate = own.dueDate ?? "", doneDate = own.doneDate ?? "";
        const name = library.children.find(c => c.id === id)?.nickname ?? "bé";
        if (!dueDate && !doneDate) throw new Error(`Nhập ngày hẹn hoặc ngày đã tiêm cho ${name}.`);
        if (doneDate > today) throw new Error(`Ngày đã ${consult ? "tư vấn" : "tiêm"} không thể ở tương lai.`);
        return { id: entry?.id ?? idFor(id), childId: id, at: entry?.at ?? nowStamp, note: notesPerChild ? (perChild[id]?.note ?? "").trim() : trimmed("note"), kind, consult, name: trimmed("name"), dose: trimmed("dose"), place: trimmed("place"), dueDate, time: dueDate ? value("time") : "", doneDate, ...cost };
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

  const setOwn = (id: string, key: string, next: string) => { setPerChild(prev => ({ ...prev, [id]: { ...prev[id], [key]: next } })); setProblem(null); };
  const timeField = (label: string, required = false) => <Field label={label} required={required} optional={!required}>
    <input type="time" lang="vi" className={FIELD + " h-11 appearance-none px-2!"} value={value("time")} onChange={e => set("time", e.target.value)} />
  </Field>;

  return <>
    <FamilyModal size={kind === "growth" ? "2xl" : "lg"} title={`${entry ? "Sửa" : "Thêm"}: ${TITLES[kind]}`} onClose={onClose} icon={<HeartPulse size={18} />}>
      <form className={FORM} onSubmit={submit} noValidate data-health-form={kind}>
        <ChildPicker kids={children} selected={childIds} onToggle={toggleChild}
          leading={several && kind === "vaccine" && children.length > 1 ? <button type="button" className={SECONDARY} aria-pressed={chosen.length === children.length} onClick={() => { setProblem(null); setChildIds(children.map(c => c.id)); }}>Tất cả các bé</button> : undefined}
          hint={several && kind === "growth" && chosen.length > 1 ? <p className="text-xs text-slate-500">Mỗi bé ghi riêng; bé để trống sẽ không được ghi nhận.</p> : undefined} />

        {kind === "intake" && <>
          <Field label="Đơn thuốc đã lưu"><select className={FIELD} value={value("medicationId")} onChange={e => set("medicationId", e.target.value)}>
            <option value="">Không chọn đơn</option>
            {medications.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></Field>
          {medications.find(m => m.id === value("medicationId"))?.instructions && <p className="whitespace-pre-wrap break-words rounded-xl border border-slate-200 p-2 text-xs text-slate-600">Hướng dẫn theo đơn: {medications.find(m => m.id === value("medicationId"))!.instructions}</p>}
          {!value("medicationId") && text("name", "Tên thuốc", 80, 0, "required")}
          {text("amount", "Lượng đã dùng (ghi theo thực tế)", 60)}
        </>}
        {kind === "medication" && <>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">{text("name", "Tên thuốc", 80, 0, "required")}{text("prescriber", "Người kê đơn", 80, 0, "optional")}</div>
          {text("instructions", "Hướng dẫn sử dụng theo đơn", 1000, 3)}
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[460px]:grid-cols-2">
            <DateField id="health-start" label="Ngày bắt đầu" value={value("startDate")} onChange={v => set("startDate", v)} onValid={setValid("startDate")} />
            <DateField id="health-end" label="Ngày kết thúc" value={value("endDate")} onChange={v => set("endDate", v)} onValid={setValid("endDate")} />
          </div>
          <p className="text-xs text-slate-500">Để trống nếu bác sĩ chưa chỉ định. Lưu đơn không đánh dấu là đã dùng thuốc.</p>
        </>}
        {kind === "episode" && <>
          {text("title", "Tên đợt bệnh", 80, 0, "required")}
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={value("closed") === "true"} onChange={e => set("closed", String(e.target.checked))} />Đợt này đã kết thúc</label>
        </>}

        {kind === "vaccine" && <>
          <div className="grid min-w-0 gap-1.5"><p className={LABEL}>Loại lịch</p>
            <Choice label="Loại lịch" options={[["false", "Mũi tiêm"], ["true", "Lịch tư vấn"]]} selected={String(consult)} onPick={key => set("consult", key)} />
          </div>
          {text("name", consult ? "Nội dung tư vấn" : "Tên vắc xin", 80, 0, "required")}
          <div className="grid min-w-0 grid-cols-1 gap-3 min-[380px]:grid-cols-2">{text("dose", "Mũi số", 40, 0, "optional")}{text("place", "Cơ sở tiêm", 120, 0, "optional")}</div>
          {several && chosen.length > 1 && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={separate}
            onChange={e => { setSeparate(e.target.checked); if (e.target.checked) setPerChild(prev => Object.fromEntries(chosen.map(c => [c.id, { ...prev[c.id], dueDate: value("dueDate"), doneDate: value("doneDate") }]))); }} />Ngày khác nhau cho từng bé</label>}
          {separate && chosen.length > 1 ? chosen.map(child => <fieldset key={child.id} className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-slate-200 p-3 min-[460px]:grid-cols-2" data-vaccine-child={child.id}>
            <legend className="px-1 text-sm font-bold text-slate-900">{child.nickname}</legend>
            {([["dueDate", "Ngày hẹn", undefined], ["doneDate", consult ? "Ngày đã tư vấn" : "Ngày đã tiêm", today]] as const).map(([name, label, max]) => <DateField key={name} id={`health-${name}-${child.id}`} label={label} max={max} value={perChild[child.id]?.[name] ?? ""}
              onChange={v => { setPerChild(prev => ({ ...prev, [child.id]: { ...prev[child.id], [name]: v } })); setProblem(null); }} onValid={setValid(name + child.id)} />)}
          </fieldset>) : <div className="grid min-w-0 grid-cols-1 gap-3 min-[460px]:grid-cols-2">
            <DateField id="health-due" label="Ngày hẹn" value={value("dueDate")} onChange={v => set("dueDate", v)} onValid={setValid("dueDate")} />
            <DateField id="health-done" label={consult ? "Ngày đã tư vấn" : "Ngày đã tiêm"} value={value("doneDate")} onChange={v => set("doneDate", v)} onValid={setValid("doneDate")} max={today} />
          </div>}
          {timeField("Giờ hẹn")}
          <p className="text-xs text-slate-500">Chỉ ghi theo lịch của bác sĩ hoặc cơ sở tiêm. Ứng dụng không tự đánh dấu đã tiêm và không gợi ý lịch hay loại vắc xin.</p>
        </>}

        {kind !== "medication" && kind !== "vaccine" && <div className={`grid min-w-0 grid-cols-1 gap-3 ${kind === "visit" || kind === "episode" ? "" : "min-[360px]:grid-cols-[minmax(0,1fr)_9rem] min-[460px]:grid-cols-[minmax(0,1fr)_10rem]"}`}>
          <DateField id="health-date" required label={kind === "visit" ? "Ngày khám" : kind === "episode" ? "Bắt đầu từ ngày" : "Ngày"} value={value("date")} onChange={v => set("date", v)} onValid={setValid("date")} max={today} />
          {(kind === "growth" || kind === "log" || kind === "intake") && timeField("Giờ", true)}
        </div>}

        {kind === "growth" && <div className="@container min-w-0"><div className={`grid min-w-0 gap-3 ${chosen.length > 1 ? "@min-[38rem]:grid-cols-2" : ""}`}>
          {chosen.map(child => { const own = perChild[child.id] ?? {}; return <section key={child.id} role="group" aria-label={child.nickname} data-growth-child={child.id}
            className={`@container grid min-w-0 content-start gap-2.5 rounded-2xl border border-t-4 border-slate-200 p-3 ${CHILD_TONES[child.color].accent}`}>
            <h3 className={`justify-self-start rounded-lg px-2 py-0.5 text-sm font-bold ${CHILD_TONES[child.color].badge}`}>{child.nickname}</h3>
            <div className="grid min-w-0 grid-cols-2 gap-2 @min-[17rem]:grid-cols-3">
              {METRICS.map(([key, label, unit]) => <Field key={key} label={label}><UnitInput unit={unit} label={label} value={own[key] ?? ""} onChange={v => setOwn(child.id, key, v)} /></Field>)}
            </div>
            {own.note || noted.includes(child.id) ? <Field label="Ghi chú" optional><input className={FIELD} autoFocus={noted.includes(child.id)} maxLength={500} value={own.note ?? ""} onChange={e => setOwn(child.id, "note", e.target.value)} /></Field>
              : <button type="button" className={LINK + " -ml-2 justify-self-start"} aria-label={`Thêm ghi chú cho ${child.nickname}`} onClick={() => setNoted(prev => [...prev, child.id])}>+ Ghi chú</button>}
          </section>; })}
        </div></div>}

        {kind === "log" && <>
          <div className="grid min-w-0 gap-1.5"><p className={LABEL}>Triệu chứng quan sát được</p>
            <Choice label="Triệu chứng" options={SYMPTOMS} selected={symptoms} onPick={key => { setProblem(null); setSymptoms(prev => prev.includes(key) ? prev.filter(s => s !== key) : [...prev, key]); }} />
          </div>
          {symptoms.includes("other") && text("other", "Triệu chứng khác", 200)}
          <Field label="Nhiệt độ đo được" optional><UnitInput unit="°C" label="Nhiệt độ đo được" value={value("temperature")} onChange={v => set("temperature", v)} /></Field>
          <div className="grid min-w-0 gap-1.5"><p className={LABEL}>Tình trạng phụ huynh ghi nhận</p>
            <Choice label="Tình trạng" options={CONDITIONS} selected={value("condition")} onPick={key => set("condition", value("condition") === key ? "" : key)} />
          </div>
        </>}

        {kind === "visit" && <>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">{text("place", "Cơ sở khám bệnh", 120)}{text("doctor", "Bác sĩ", 80, 0, "optional")}</div>
          {text("reason", "Lý do khám", 500, 2)}
          {text("conclusion", "Kết luận do bác sĩ cung cấp", 1000, 3)}
          {text("advice", "Dặn dò", 1000, 3)}
          <DateField id="health-follow" optional label="Ngày tái khám" value={value("followUp")} onChange={v => set("followUp", v)} onValid={setValid("followUp")} />
        </>}
        {episodePicker}
        {several && kind === "vaccine" && chosen.length > 1 && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" className="size-5" checked={ownNotes}
          onChange={e => { setOwnNotes(e.target.checked); if (e.target.checked) setPerChild(prev => Object.fromEntries(chosen.map(c => [c.id, { ...prev[c.id], note: prev[c.id]?.note ?? value("note") }]))); }} />Ghi chú riêng cho từng bé</label>}
        {notesPerChild ? chosen.map(child => <Field key={child.id} label={`Ghi chú cho ${child.nickname}`}><textarea className={FIELD} rows={2} maxLength={2000} value={perChild[child.id]?.note ?? ""} onChange={e => setOwn(child.id, "note", e.target.value)} /></Field>)
          : kind !== "growth" && text("note", kind === "log" ? "Ghi chú diễn biến" : kind === "vaccine" ? "Ghi chú, phản ứng bạn quan sát" : "Ghi chú", 2000, 2)}

        {hasCost && <CurrencyInput label={kind === "vaccine" && !value("doneDate") ? "Chi phí dự kiến · tùy chọn" : "Chi phí ghi tay · tùy chọn"} value={value("cost")} onChange={v => set("cost", v.slice(0, 12))} />}
        {hasCost && <p className="-mt-2 text-xs text-slate-500">Số ghi tay không được tính vào chi phí thực tế cho đến khi liên kết với giao dịch.</p>}
        {hasCost && entry && recordCost?.panel(entry, onClose)}

        {entry && <button type="button" className={DANGER + " justify-self-start"} disabled={data.saving} onClick={remove}><Trash2 size={16} />Xóa bản ghi</button>}
        <FormFooter error={problem ?? data.error} saving={data.saving} onClose={onClose} submitLabel={kind === "growth" ? "Lưu số đo" : "Lưu"} />
      </form>
    </FamilyModal>
    <ConfirmDialog action={confirm} onCancel={() => setConfirm(null)} />
  </>;
}
