"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileDown, FileSpreadsheet, FileText, Printer, Share2 } from "lucide-react";
import AppModal from "@/src/components/ui/AppModal";
import { SaveError } from "@/src/components/ui/SaveError";
import { memoriesOf } from "@/src/lib/family-care/development";
import { fullDate, yearOf, type Child, type MealEntry } from "@/src/lib/family-care/familyCare";
import { buildReport, defaultSections, PRESETS, RANGE_PRESETS, REPORT_TYPES, reportRange, SECTIONS, type RangePreset, type ReportType } from "@/src/lib/family-care/report/build";
import { canShare, download, share } from "@/src/lib/family-care/report/deliver";
import { buildPdfInWorker } from "@/src/lib/family-care/report/pdfInWorker";
import { buildXlsx } from "@/src/lib/family-care/report/xlsx";
import { useChildFinance } from "@/src/lib/family-care/useChildFinance";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import ReportSheet from "./ReportSheet";
import { DateField, FIELD, Field, PRIMARY, SECONDARY } from "./shared";

export type ReportRequest = { type: ReportType; childId?: string; sections?: string[]; anchor?: string; preset?: RangePreset };

const stamp = () => {
  const now = new Date();
  return `Lập lúc ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
};
const MONEY_SECTIONS = ["expenses", "budgets", "funds"];

export default function ReportCenter({ request, data, kids, today, onClose }: {
  request: ReportRequest; data: FamilyCareData; kids: Child[]; today: string; onClose: () => void;
}) {
  const [type, setType] = useState<ReportType>(request.type);
  const [childId, setChildId] = useState(request.childId ?? "");
  const [preset, setPreset] = useState<RangePreset>(request.preset ?? PRESETS[request.type][0]);
  const [anchor, setAnchor] = useState(request.anchor ?? today);
  const [custom, setCustom] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const [sections, setSections] = useState<string[]>(request.sections ?? defaultSections(request.type));
  const [excluded, setExcluded] = useState<string[]>([]);
  const [compact, setCompact] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<{ file: File; report: unknown } | null>(null);
  const [printing, setPrinting] = useState(false);
  const job = useRef<AbortController | null>(null);
  // Closing the report center stops a PDF still being drawn.
  useEffect(() => () => job.current?.abort(), []);
  // Folded on phones so the preview starts near the top.
  const [sectionsOpen] = useState(() => window.matchMedia("(min-width: 1024px)").matches);

  const range = useMemo(() => reportRange(preset, anchor, today, custom), [preset, anchor, today, custom]);
  const needsMoney = type === "expense" || (type === "annual" && sections.some(k => MONEY_SECTIONS.includes(k)));
  const finance = useChildFinance(needsMoney);
  const doc = data.expenses;

  // Meal years are read only for a meal report.
  const [meals, setMeals] = useState<{ key: string; entries: MealEntry[] } | null>(null);
  const mealKey = type === "meals" ? `${yearOf(range.from)},${yearOf(range.to)}` : "";
  const readYear = data.readYear;
  useEffect(() => {
    if (!mealKey) return;
    let active = true;
    Promise.all([...new Set(mealKey.split(",").map(Number))].map(readYear))
      .then(rows => { if (active) setMeals({ key: mealKey, entries: rows.flatMap(r => r.document.entries) }); })
      .catch(() => { if (active) setError("Không tải được thực đơn. Đóng rồi mở lại để thử lại."); });
    return () => { active = false; };
  }, [mealKey, readYear]);

  const shown = kids.filter(k => childId ? k.id === childId : !k.archived);
  const has = (key: string) => sections.includes(key);
  const memories = (type === "development" || type === "annual") && has("memories")
    ? memoriesOf(data.development ?? [], shown.map(k => k.id)).filter(m => m.date >= range.from && m.date <= range.to) : [];
  const pictureIds = [...shown.map(k => k.photoId), ...has("photos") ? memories.filter(m => !excluded.includes(m.id)).flatMap(m => m.photoIds) : []].filter(Boolean);
  const pictureKey = pictureIds.join(",");
  const requestImages = data.requestImages;
  useEffect(() => { requestImages(pictureKey.split(",")); }, [pictureKey, requestImages]);
  const picturesPending = pictureIds.some(id => !data.images[id]);

  const loading = !data.healthLoaded || !data.development || (type === "meals" && meals?.key !== mealKey) || (needsMoney && (!doc || !finance.data || !finance.scope));
  const report = useMemo(() => loading ? null : buildReport({
    children: kids, foods: data.library?.foods ?? [], health: Object.values(data.health).flatMap(r => r.document.entries),
    dev: data.development ?? [], meals: meals?.entries ?? [], images: data.images, today, generated: `${stamp()} ngày ${fullDate(today)}`,
    finance: needsMoney ? { doc: doc!, scope: finance.scope!, data: finance.data! } : undefined,
  }, { type, childId, range, sections, excludedMemories: excluded, compact }),
  [loading, kids, data.library, data.health, data.development, data.images, meals, today, needsMoney, doc, finance.scope, finance.data, type, childId, range, sections, excluded, compact]);
  const avatars = shown.flatMap(k => data.images[k.photoId] ? [{ src: data.images[k.photoId], name: k.nickname }] : []);
  const file = ready && ready.report === report ? ready.file : null;

  function changeType(next: ReportType) {
    setType(next); setPreset(PRESETS[next][0]); setSections(defaultSections(next)); setExcluded([]); setError(null);
  }

  async function exportFile(kind: "pdf" | "xlsx") {
    if (!report || busy) return;
    const own = job.current = new AbortController();
    setBusy(kind); setError(null); setReady(null);
    try {
      // Lets the progress text appear before the work starts.
      await new Promise(resolve => setTimeout(resolve, 30));
      const blob = kind === "pdf" ? await buildPdfInWorker(report, own.signal) : buildXlsx(report);
      if (own.signal.aborted) return;
      const made = new File([blob], `${report.filename}.${kind}`, { type: blob.type });
      setReady({ file: made, report });
      download(made, made.name);
    } catch {
      if (!own.signal.aborted) setError("Không tạo được tệp. Kiểm tra kết nối rồi thử lại.");
    } finally {
      if (job.current === own) setBusy("");
    }
  }

  useEffect(() => {
    if (!printing) return;
    document.body.classList.add("fc-printing");
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    // Two frames so the printed copy and its pictures are laid out first.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => window.print()); });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("afterprint", done); document.body.classList.remove("fc-printing"); };
  }, [printing]);

  const anchored = preset === "day" || preset === "week" || preset === "month" || preset === "quarter" || (preset === "year" && type !== "annual");
  const years = Array.from({ length: 8 }, (_, i) => String(yearOf(today) - i));
  const toggle = (list: string[], key: string) => list.includes(key) ? list.filter(k => k !== key) : [...list, key];
  const check = "flex min-h-11 min-w-0 items-center gap-2 text-sm text-slate-700";

  return <AppModal open compact size="3xl" title="Báo cáo gia đình" icon={<FileText size={18} />} onClose={onClose}>
    <div className="grid min-w-0 grid-cols-1 gap-3 p-3 sm:p-4 lg:grid-cols-[17rem_minmax(0,1fr)]" data-report-center>
      <div className="grid min-w-0 content-start gap-2 lg:sticky lg:top-0 lg:self-start" data-report-config>
        <Field label="Loại báo cáo"><select className={FIELD} value={type} onChange={e => changeType(e.target.value as ReportType)}>
          {REPORT_TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="Bé"><select className={FIELD} value={childId} onChange={e => { setChildId(e.target.value); setExcluded([]); }}>
          <option value="">Tất cả các bé</option>{kids.map(k => <option key={k.id} value={k.id}>{k.nickname}{k.archived ? " (lưu trữ)" : ""}</option>)}</select></Field>
        {type === "annual" ? <Field label="Năm"><select className={FIELD} value={anchor.slice(0, 4)} onChange={e => setAnchor(`${e.target.value}-01-01`)}>{years.map(y => <option key={y}>{y}</option>)}</select></Field>
          : <Field label="Kỳ báo cáo"><select className={FIELD} value={preset} onChange={e => setPreset(e.target.value as RangePreset)}>
            {RANGE_PRESETS.filter(([key]) => PRESETS[type].includes(key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>}
        {anchored && <DateField id="report-anchor" label="Ngày trong kỳ" value={anchor} onChange={v => { if (v) setAnchor(v); }} onValid={() => undefined} />}
        {preset === "custom" && <>
          <DateField id="report-from" label="Từ ngày" value={custom.from} onChange={v => { if (v) setCustom({ ...custom, from: v }); }} onValid={() => undefined} />
          <DateField id="report-to" label="Đến ngày" value={custom.to} onChange={v => { if (v) setCustom({ ...custom, to: v }); }} onValid={() => undefined} />
        </>}
        <details className="rounded-xl border border-slate-200 px-3" open={sectionsOpen} data-report-sections>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-700">Nội dung ({sections.length})</summary>
          <div className="grid pb-1">
            {SECTIONS[type].map(item => <label key={item.key} className={check}>
              <input type="checkbox" className="size-5 shrink-0" checked={has(item.key)} onChange={() => setSections(toggle(sections, item.key))} />
              <span className="min-w-0 flex-1">{item.label}</span>{item.sensitive && <span className="text-[11px] font-semibold text-amber-700">Riêng tư</span>}
            </label>)}
            {type === "vaccine" && <label className={check}><input type="checkbox" className="size-5 shrink-0" checked={compact} onChange={e => setCompact(e.target.checked)} />Bản gọn để mang đi khám</label>}
          </div>
        </details>
        {memories.length > 0 && <details className="rounded-xl border border-slate-200 px-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-700">Chọn kỷ niệm ({memories.filter(m => !excluded.includes(m.id)).length}/{memories.length})</summary>
          <div className="grid max-h-56 overflow-y-auto pb-1">{memories.map(m => <label key={m.id} className={check}>
            <input type="checkbox" className="size-5 shrink-0" checked={!excluded.includes(m.id)} onChange={() => setExcluded(toggle(excluded, m.id))} />
            <span className="min-w-0 break-words">{fullDate(m.date)} · {m.title}</span></label>)}</div>
        </details>}
      </div>

      <div className="min-w-0 rounded-xl border border-slate-200 bg-[#ffffff] p-3 sm:p-4" data-report-preview>
        {report ? <ReportSheet report={report} avatars={avatars} />
          : <p role="status" className="py-8 text-center text-sm text-slate-500">{finance.error || data.expensesError ? "Không tải được dữ liệu tài chính." : "Đang chuẩn bị báo cáo…"}</p>}
        {!report && finance.error && <button type="button" className={SECONDARY + " mx-auto flex"} onClick={finance.refresh}>Thử lại</button>}
      </div>
    </div>

    <div className="sticky bottom-0 z-10 grid gap-1.5 border-t border-slate-200 bg-white px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4" data-report-actions>
      <SaveError message={error} />
      {busy && <p role="status" className="flex items-center justify-between gap-2 text-sm text-blue-700">Đang tạo {busy === "pdf" ? "PDF" : "Excel"}…
        <button type="button" className={SECONDARY} onClick={() => { job.current?.abort(); setBusy(""); }}>Hủy</button></p>}
      {file && <p role="status" className="min-w-0 break-words text-xs text-slate-600">Đã tạo {file.name}.
        <button type="button" className="ml-1 min-h-11 font-semibold text-blue-700 underline" onClick={() => download(file, file.name)}>Tải lại</button></p>}
      <div className="flex min-w-0 gap-2 sm:justify-end">
        <button type="button" className={PRIMARY + " flex-1 sm:flex-none"} disabled={!report || Boolean(busy) || picturesPending && has("photos")} onClick={() => void exportFile("pdf")}><FileDown size={16} />PDF</button>
        <button type="button" className={SECONDARY + " flex-1 sm:flex-none"} disabled={!report || Boolean(busy)} onClick={() => void exportFile("xlsx")}><FileSpreadsheet size={16} />Excel</button>
        <button type="button" className={SECONDARY + " flex-1 sm:flex-none"} disabled={!report || Boolean(busy)} onClick={() => setPrinting(true)}><Printer size={16} />In</button>
        {file && canShare(file) && <button type="button" className={SECONDARY + " flex-1 sm:flex-none"} onClick={() => void share(file).catch(() => setError("Không chia sẻ được. Hãy dùng nút Tải lại."))}><Share2 size={16} />Chia sẻ</button>}
      </div>
    </div>
    {printing && report && createPortal(<div data-print-root data-wide={report.landscape || undefined}><ReportSheet report={report} avatars={avatars} full /></div>, document.body)}
  </AppModal>;
}
