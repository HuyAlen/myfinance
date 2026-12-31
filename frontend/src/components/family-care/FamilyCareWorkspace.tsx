"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Baby, ChevronLeft, ChevronRight, Copy, LayoutTemplate, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import {
  addDays, addMonths, entriesOn, fullDate, monthDates, placeEntry, findDuplicate, shortDate, slotLabel,
  WEEKDAY_LONG, weekDates, weekdayOf, yearOf, type Child, type MealEntry, type MealSlot,
} from "@/src/lib/family-care/familyCare";
import { careProblem, currentStamp, instant, monthOf, monthsBetween, planLog, runningSleeps, upsertCare, type CareKind, type SleepLog } from "@/src/lib/family-care/careLog";
import { useFamilyCare } from "@/src/lib/family-care/useFamilyCare";
import { useMealDrag, type DropTarget } from "@/src/lib/family-care/useMealDrag";
import CareCharts from "./CareCharts";
import HealthDialog, { type HealthDraft } from "./HealthDialog";
import { HealthTab, TodayHealth, type HealthSection } from "./HealthViews";
import CareDialog, { type CareDraft } from "./CareDialog";
import { ChildSummaries, DayPicker, PlannedMeals, QuickActions, RunningSleeps, Timeline, type CareActions } from "./CareViews";
import ChildProfiles, { ChildEditor, newChild } from "./ChildProfiles";
import FoodLibrary from "./FoodLibrary";
import { CopyDialog, EntryDialog, newEntry, TemplateDialog, type EntryDraft } from "./MealDialogs";
import { DayMeals, MonthGrid, WeekGrid, WeekStrip, type MealActions } from "./MealViews";
import { Avatar, chip, Empty, ICON_BUTTON, PANEL, PRIMARY, SECONDARY } from "./shared";

const TABS = [["today", "Hôm nay"], ["plan", "Thực đơn"], ["diary", "Nhật ký"], ["health", "Sức khỏe"], ["foods", "Kho món ăn"], ["profiles", "Hồ sơ"]] as const;
type Tab = typeof TABS[number][0];
type Mode = "day" | "week" | "month";

const WIDE = "(min-width: 768px)";
const subscribe = (callback: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};

/** Re-reads the clock for running timers, also after the phone was asleep. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  return now;
}

function Skeleton() {
  return <div className="grid gap-3" role="status" aria-label="Đang tải dữ liệu gia đình">
    {[12, 40, 24].map(height => <div key={height} className="animate-pulse rounded-2xl bg-slate-200" style={{ height: `${height / 4}rem` }} />)}
  </div>;
}

function DateNav({ label, date, step, onChange, today }: { label: string; date: string; step: (direction: -1 | 1) => string; onChange: (date: string) => void; today: string }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-1.5">
    <button type="button" className={ICON_BUTTON + " border border-slate-200"} aria-label="Lùi lại" onClick={() => onChange(step(-1))}><ChevronLeft size={18} /></button>
    <p className="min-w-0 flex-1 text-center text-sm font-bold text-slate-900 sm:flex-none sm:min-w-52" data-date-label>{label}</p>
    <button type="button" className={ICON_BUTTON + " border border-slate-200"} aria-label="Tiến tới" onClick={() => onChange(step(1))}><ChevronRight size={18} /></button>
    <button type="button" className={SECONDARY} disabled={date === today} onClick={() => onChange(today)}>Hôm nay</button>
    <div className="w-48 min-w-0"><label htmlFor="family-care-date" className="sr-only">Chọn ngày</label><FormattedDateInput id="family-care-date" format={DEFAULT_DATE_DISPLAY_FORMAT} min="2000-01-01" max="2100-12-31" value={date} onChange={value => { if (value) onChange(value); }} /></div>
  </div>;
}

function Workspace({ userId }: { userId: string }) {
  const today = formatLocalISODate();
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => false);
  const [tab, setTab] = useState<Tab>("today");
  const [date, setDate] = useState(today);
  const [pickedMode, setMode] = useState<Mode | null>(null);
  const mode: Mode = pickedMode ?? (wide ? "week" : "day");
  const [childId, setChildId] = useState("");
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);
  const [childDraft, setChildDraft] = useState<Child | null>(null);
  const [dialog, setDialog] = useState<"copy" | "template" | null>(null);
  const [careDraft, setCareDraft] = useState<CareDraft | null>(null);
  const [kind, setKind] = useState<CareKind | "">("");
  const [healthDraft, setHealthDraft] = useState<HealthDraft | null>(null);
  const [section, setSection] = useState<HealthSection>("growth");
  const now = useNow();

  const week = weekDates(date);
  const visible = tab === "plan" && mode === "month" ? monthDates(date) : [...week, addDays(date, 7)];
  // A month back from both the viewed day and today: 30-day history and any sleep still running.
  const careMonths = [...new Set([date < today ? date : today, today].flatMap(day => monthsBetween(addDays(day, -31), day)))];
  const data = useFamilyCare(userId, [visible[0], visible[visible.length - 1], today, addDays(today, 7)].map(yearOf), careMonths);
  const library = data.library;
  const entries = Object.values(data.meals).flatMap(row => row.document.entries);
  const active = library?.children.filter(c => !c.archived) ?? [];
  const selectedChild = active.some(c => c.id === childId) ? childId : "";

  const toast = useToast();
  function drop(id: string, target: DropTarget) {
    const source = entries.find(e => e.id === id);
    if (!source) return;
    const next: MealEntry = { ...source, date: target.date, slot: target.slot as MealSlot, slotName: target.slotName };
    if (findDuplicate(entries, next, id)) { toast.info("Bữa đó đã có món này cho bé đã chọn."); return; }
    void data.updateEntries([yearOf(target.date), yearOf(source.date)], current => findDuplicate(current, next, id) ? current : placeEntry(current, next, target.beforeId));
  }
  const drag = useMealDrag(drop);
  const actions: MealActions = {
    ...drag,
    onAdd: (day, slot, slotName) => { data.clearError(); setEntryDraft(newEntry(day, slot, selectedChild ? [selectedChild] : active.map(c => c.id), slotName)); },
    onOpen: entry => { data.clearError(); setEntryDraft({ entry, isNew: false }); },
  };
  const careEntries = Object.values(data.care).flatMap(row => row.document.entries);
  const careLoaded = careMonths.every(month => data.care[month]);
  const shownKids = library?.children.filter(c => selectedChild ? c.id === selectedChild : !c.archived) ?? [];
  const openCare = (draft: CareDraft) => { data.clearError(); setCareDraft(draft); };
  const oneChild = selectedChild ? [selectedChild] : active.length === 1 ? [active[0].id] : [];
  const care: CareActions = {
    onNew: newKind => openCare({ kind: newKind, date: date > today ? today : date, childIds: oneChild }),
    onEdit: entry => openCare({ kind: entry.kind, date: entry.at.slice(0, 10), childIds: [entry.childId], entry }),
    onRecordPlan: (plan, childIds) => {
      const open = childIds.filter(id => !planLog(careEntries, plan.id, id));
      if (open.length) openCare({ kind: "meal", date: plan.date, childIds: open, plan });
      else toast.info("Món này đã được ghi nhận. Sửa trong tab Hôm nay hoặc Nhật ký.");
    },
    onWake: sleep => { void wake(sleep); },
  };
  async function wake(sleep: SleepLog) {
    const next: SleepLog = { ...sleep, end: currentStamp() };
    // Too long or too short to be right: let the parent correct the times.
    if (careProblem(careEntries, [next], instant(next.end))) { care.onEdit(sleep); toast.info("Hãy kiểm tra giờ bắt đầu và giờ thức dậy."); return; }
    const saved = await data.updateCare([monthOf(sleep.at)], current =>
      runningSleeps(current).some(e => e.id === sleep.id) ? upsertCare(current, [next]) : current);
    if (saved) toast.success("Đã ghi nhận giờ thức dậy.");
  }
  const healthEntries = Object.values(data.health).flatMap(row => row.document.entries);
  const openHealth = (healthKind: HealthDraft["kind"], extra?: Partial<HealthDraft>) => {
    data.clearError();
    // Measuring is usually done for everyone at once; a child left blank is simply skipped.
    setHealthDraft({ kind: healthKind, childIds: healthKind === "growth" ? shownKids.map(c => c.id) : oneChild, ...extra });
  };
  const openDay = (day: string) => { setDate(day); setMode("day"); setTab("plan"); };

  if (data.loadError) return <section className={PANEL + " grid gap-3"} data-family-care={data.notReady ? "not-ready" : "error"}>
    <SaveError message={data.loadError} />
    {data.notReady && <p className="text-sm text-slate-600">Quản trị viên cần chạy migration cơ sở dữ liệu cho tính năng này. Dữ liệu tài chính của bạn không bị ảnh hưởng.</p>}
    <button type="button" className={SECONDARY + " justify-self-start"} onClick={data.reload}><RefreshCw size={16} />Thử lại</button>
  </section>;
  if (!library) return <Skeleton />;

  const loaded = visible.every(day => data.meals[yearOf(day)]);
  const needChild = <Empty title="Chưa có hồ sơ bé"><p className="text-sm text-slate-500">Thêm hồ sơ để lập thực đơn, ghi nhật ký và theo dõi sức khỏe.</p>
    <button type="button" className={PRIMARY} onClick={() => setChildDraft(newChild())}><Plus size={16} />Thêm bé</button></Empty>;
  const viewProps = { data, entries, childId: selectedChild, actions };

  return <div className="grid min-w-0 gap-3" data-family-care="ready">
    <div className="flex min-w-0 gap-2 overflow-x-auto overscroll-x-contain p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Chọn bé">
      <button type="button" className={chip(!selectedChild)} aria-pressed={!selectedChild} onClick={() => setChildId("")}>Tất cả các bé</button>
      {active.map(child => <button key={child.id} type="button" className={chip(selectedChild === child.id)} aria-pressed={selectedChild === child.id} onClick={() => setChildId(child.id)}>
        <Avatar child={child} images={data.images} size="size-6" />{child.nickname}
      </button>)}
      <button type="button" className={chip(false) + " border-dashed"} onClick={() => setChildDraft(newChild())}><Baby size={16} />Thêm bé</button>
    </div>
    <div className="grid min-w-0 grid-cols-3 sm:grid-cols-6 gap-1 rounded-2xl border border-slate-200 bg-white p-1" role="tablist" aria-label="Chăm sóc con cái">
      {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`min-h-11 min-w-0 rounded-xl px-1 text-xs font-bold leading-4 sm:text-sm ${tab === key ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => setTab(key)}>{label}</button>)}
    </div>
    {!entryDraft && !childDraft && !dialog && !careDraft && !healthDraft && tab !== "foods" && <SaveError message={data.error} onDismiss={data.clearError} />}
    {data.saving && <p role="status" className="text-xs font-semibold text-blue-700">Đang lưu…</p>}

    {tab === "today" && (!active.length ? needChild : <div className="grid min-w-0 grid-cols-1 gap-3" data-care-dashboard>
      <DayPicker date={date} today={today} onChange={setDate} />
      <QuickActions disabled={date > today || !careLoaded} onNew={care.onNew} />
      {date > today && <p className="text-xs text-slate-500">Chưa thể ghi nhận cho ngày trong tương lai.</p>}
      {!careLoaded || !loaded ? <Skeleton /> : <>
        <RunningSleeps entries={careEntries} kids={shownKids} now={now} actions={care} />
        <ChildSummaries entries={careEntries} kids={shownKids} images={data.images} date={date} now={now} actions={care} />
        {data.healthLoaded && <TodayHealth entries={healthEntries} kids={shownKids} today={today} open={openHealth} onMore={() => setTab("health")} />}
        <PlannedMeals plan={entries} entries={careEntries} kids={active} date={date} childId={selectedChild} canRecord={date <= today} actions={care}
          onAdd={slot => actions.onAdd(date, slot)} onOpenPlan={() => setTab("plan")} />
        <CareCharts entries={careEntries} kids={shownKids} date={date > today ? today : date} now={now} />
        <section className={PANEL} data-upcoming>
          <h2 className="mb-1 text-sm font-bold text-slate-900">Thực đơn sắp tới</h2>
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }, (_, i) => addDays(date, i + 1)).map(day => {
            const items = entriesOn(entries, day, selectedChild);
            return <li key={day} className="min-w-0"><button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-1 text-left text-xs hover:bg-slate-50" onClick={() => setDate(day)}>
              <span className="w-12 shrink-0 font-bold tabular-nums text-slate-700">{shortDate(day)}</span>
              <span className="min-w-0 flex-1 truncate text-slate-500">{items.length ? items.map(e => `${slotLabel(e)}: ${e.foodName}`).join(" · ") : "Chưa có món"}</span>
            </button></li>;
          })}</ul>
        </section>
      </>}
    </div>)}

    {tab === "diary" && (!active.length ? needChild : <div className="grid min-w-0 grid-cols-1 gap-3" data-care-diary>
      <DayPicker date={date} today={today} onChange={setDate} />
      <QuickActions disabled={date > today || !careLoaded} onNew={care.onNew} />
      {!careLoaded ? <Skeleton /> : <>
        <RunningSleeps entries={careEntries} kids={shownKids} now={now} actions={care} />
        <Timeline entries={careEntries} kids={library.children} date={date} childId={selectedChild} kind={kind} onKind={setKind} actions={care} />
      </>}
    </div>)}

    {tab === "plan" && (!active.length ? needChild : <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5" role="group" aria-label="Chế độ xem">
          {(["day", "week", "month"] as const).map(value => <button key={value} type="button" className={chip(mode === value)} aria-pressed={mode === value} onClick={() => setMode(value)}>{value === "day" ? "Ngày" : value === "week" ? "Tuần" : "Tháng"}</button>)}
        </div>
        <div className="flex min-w-0 flex-wrap gap-1.5">
          <button type="button" className={SECONDARY} onClick={() => { data.clearError(); setDialog("copy"); }}><Copy size={16} />Sao chép</button>
          <button type="button" className={SECONDARY} onClick={() => { data.clearError(); setDialog("template"); }}><LayoutTemplate size={16} />Mẫu</button>
          <button type="button" className={PRIMARY} onClick={() => actions.onAdd(date, "lunch")}><Plus size={16} />Thêm món</button>
        </div>
      </div>
      <DateNav date={date} today={today} onChange={setDate}
        label={mode === "day" ? `${WEEKDAY_LONG[weekdayOf(date)]}, ${fullDate(date)}` : mode === "week" ? `${shortDate(week[0])} – ${shortDate(week[6])}/${week[6].slice(0, 4)}` : `Tháng ${Number(date.slice(5, 7))}/${date.slice(0, 4)}`}
        step={direction => mode === "month" ? addMonths(date, direction) : addDays(date, direction * (mode === "week" ? 7 : 1))} />
      {!loaded ? <Skeleton /> : mode === "month" ? <MonthGrid date={date} today={today} entries={entries} childId={selectedChild} onPickDay={openDay} />
        : mode === "day" ? <>
          <WeekStrip dates={week} selected={date} today={today} entries={entries} childId={selectedChild} onPick={setDate} />
          <DayMeals date={date} {...viewProps} />
        </> : <div className="@container min-w-0">
          <div className="hidden @min-[40rem]:block"><WeekGrid dates={week} today={today} {...viewProps} onPickDay={openDay} /></div>
          <div className="grid min-w-0 gap-2 @min-[40rem]:hidden">
            <WeekStrip dates={week} selected={date} today={today} entries={entries} childId={selectedChild} onPick={setDate} />
            <DayMeals date={date} {...viewProps} />
          </div>
        </div>}
      <p className="text-xs text-slate-500">Kéo để sắp xếp hoặc đổi bữa (trên điện thoại: nhấn giữ). Cũng có thể chạm vào món để đổi ngày, đổi bữa hoặc thứ tự.</p>
    </div>)}

    {tab === "health" && (!active.length ? needChild : !data.healthLoaded ? <Skeleton />
      : <HealthTab section={section} onSection={setSection} childId={selectedChild} entries={healthEntries} kids={shownKids} everyone={library.children} images={data.images} today={today} open={openHealth} />)}

    {tab === "foods" && <FoodLibrary data={data} />}
    {tab === "profiles" && <ChildProfiles data={data} onEdit={child => { data.clearError(); setChildDraft(child); }} />}

    {entryDraft && <EntryDialog key={entryDraft.entry.id} draft={entryDraft} data={data} entries={entries} onClose={() => { setEntryDraft(null); data.clearError(); }}
      onRecord={entryDraft.entry.date <= today && careLoaded ? () => { const plan = entryDraft.entry; setEntryDraft(null); care.onRecordPlan(plan, plan.childIds); } : undefined} />}
    {careDraft && <CareDialog key={careDraft.entry?.id ?? careDraft.kind} draft={careDraft} data={data} entries={careEntries} onClose={() => { setCareDraft(null); data.clearError(); }} />}
    {childDraft && <ChildEditor key={childDraft.id} child={childDraft} data={data} onClose={() => { setChildDraft(null); data.clearError(); }} />}
    {healthDraft && <HealthDialog key={healthDraft.entry?.id ?? healthDraft.kind} draft={healthDraft} data={data} entries={healthEntries} onClose={() => { setHealthDraft(null); data.clearError(); }} />}
    {dialog === "copy" && <CopyDialog data={data} date={date} onClose={() => { setDialog(null); data.clearError(); }} />}
    {dialog === "template" && <TemplateDialog data={data} date={date} onClose={() => { setDialog(null); data.clearError(); }} />}
  </div>;
}

export default function FamilyCareWorkspace() {
  const { user, loading } = useAuth();
  useSuppressGlobalFabsWhileOpen(true);
  if (loading) return <Skeleton />;
  if (!user) return <p className={PANEL + " text-sm text-slate-600"}>Đăng nhập để xem dữ liệu gia đình.</p>;
  return <Workspace key={user.id} userId={user.id} />;
}
