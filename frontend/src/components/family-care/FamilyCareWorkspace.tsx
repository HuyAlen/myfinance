"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, Copy, DatabaseBackup, FileText, HeartPulse, LayoutTemplate, Plus, ReceiptText, RefreshCw, Sprout, Syringe, UserRound, UserRoundPlus, UtensilsCrossed } from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import FormattedDateInput from "@/src/components/ui/FormattedDateInput";
import { SaveError } from "@/src/components/ui/SaveError";
import { useToast } from "@/src/components/ui/ToastProvider";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import { DEFAULT_DATE_DISPLAY_FORMAT } from "@/src/lib/date/dateDisplay";
import {
  addDays, addMonths, fullDate, LIMITS, monthDates, placeEntry, findDuplicate, shortDate,
  WEEKDAY_LONG, weekDates, weekdayOf, yearOf, type Child, type MealEntry, type MealSlot,
} from "@/src/lib/family-care/familyCare";
import { useFamilyCare } from "@/src/lib/family-care/useFamilyCare";
import { useMealDrag, type DropTarget } from "@/src/lib/family-care/useMealDrag";
import HealthDialog, { type HealthDraft } from "./HealthDialog";
import { HealthTab, type HealthSection } from "./HealthViews";
import { Appointments, ChildOverview, HealthShortcuts } from "./TodayViews";
import VaccineTab from "./VaccineViews";
import { DevelopmentDialog, PhotoViewer, type DevDraft, type ViewerItem } from "./DevelopmentDialogs";
import DevelopmentTab, { TodayMilestones, type DevSection, type OpenDev } from "./DevelopmentViews";
import ChildProfiles, { ChildEditor, newChild } from "./ChildProfiles";
import FoodLibrary from "./FoodLibrary";
import { CopyDialog, EntryDialog, newEntry, TemplateDialog, type EntryDraft } from "./MealDialogs";
import { DayMeals, MonthGrid, WeekGrid, WeekStrip, type MealActions } from "./MealViews";
import { Avatar, BUTTON, CardTitle, Empty, ICON_BUTTON, LINK, PANEL, PRIMARY, SECONDARY, Segmented, TabBar } from "./shared";
import { publishFamily } from "@/src/lib/family-care/reminderStore";
import type { ReportRequest } from "./ReportCenter";
import { childCategory, periodRange, setChildCategory } from "@/src/lib/family-care/expenses";
import { useChildFinance } from "@/src/lib/family-care/useChildFinance";
import { RecordCostProvider } from "./costContext";
import ExpenseDialogs from "./ExpenseDialogs";
import { ExpenseTab, ProfileExpenses, recordCost, TodayExpenses, type ExpenseDialog, type ExpenseFilter } from "./ExpenseViews";

// Report and export code is downloaded only when asked for.
const ReportCenter = dynamic(() => import("./ReportCenter"), { ssr: false });
const BackupDialog = dynamic(() => import("./BackupDialog"), { ssr: false });

const TABS = [["today", "Hôm nay", CalendarCheck], ["plan", "Thực đơn", CalendarDays], ["health", "Sức khỏe", HeartPulse], ["vaccines", "Tiêm chủng", Syringe], ["development", "Phát triển", Sprout], ["expenses", "Chi phí", ReceiptText], ["foods", "Kho món ăn", UtensilsCrossed], ["profiles", "Hồ sơ", UserRound]] as const;
type Tab = typeof TABS[number][0];
const TAB_TONES: Partial<Record<Tab, string>> = {
  plan: "fc-tone-amber bg-(--tone-soft) text-(--tone)",
  health: "bg-cyan-50 text-(--fc-health)",
  vaccines: "bg-cyan-50 text-(--fc-health)",
  development: "fc-tone-violet bg-(--tone-soft) text-(--tone)",
};
const REPORT_BUTTON = BUTTON + " rounded-full! bg-blue-50 text-blue-700 hover:bg-blue-100";
const MODES = [["day", "Ngày"], ["week", "Tuần"], ["month", "Tháng"]] as const;
const pill = (on: boolean) => `inline-flex min-h-11 min-w-0 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 text-sm sm:gap-1.5 sm:px-3 font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${on ? "border-blue-600 bg-blue-50 text-blue-700" : "border-transparent text-slate-600 hover:bg-slate-100"}`;
const isTab = (v: string | null): v is Tab => TABS.some(([key]) => key === v);
type Mode = "day" | "week" | "month";

const WIDE = "(min-width: 768px)";
const subscribe = (callback: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};

function Skeleton() {
  return <div className="grid gap-3" role="status" aria-label="Đang tải dữ liệu gia đình">
    {[12, 40, 24].map(height => <div key={height} className="animate-pulse rounded-2xl bg-slate-200" style={{ height: `${height / 4}rem` }} />)}
  </div>;
}

function DateNav({ label, date, step, onChange, today }: { label: string; date: string; step: (direction: -1 | 1) => string; onChange: (date: string) => void; today: string }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-1.5">
    <button type="button" className={ICON_BUTTON} aria-label="Lùi lại" onClick={() => onChange(step(-1))}><ChevronLeft size={18} /></button>
    <p className="min-w-0 flex-1 text-center text-sm font-bold text-slate-900 sm:flex-none sm:min-w-36" data-date-label>{label}</p>
    <button type="button" className={ICON_BUTTON} aria-label="Tiến tới" onClick={() => onChange(step(1))}><ChevronRight size={18} /></button>
    <button type="button" className={LINK} disabled={date === today} onClick={() => onChange(today)}>Hôm nay</button>
    <div className="w-full min-w-0 min-[460px]:w-44 [&_p]:sr-only"><label htmlFor="family-care-date" className="sr-only">Chọn ngày</label><FormattedDateInput id="family-care-date" format={DEFAULT_DATE_DISPLAY_FORMAT} min="2000-01-01" max="2100-12-31" value={date} onChange={value => { if (value) onChange(value); }} /></div>
  </div>;
}

function Workspace({ userId }: { userId: string }) {
  const today = formatLocalISODate();
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => false);
  // A reminder links to a tab; picking a tab afterwards clears that link.
  const params = useSearchParams();
  const linked = params.get("tab");
  const [pickedTab, setPickedTab] = useState<{ tab: Tab; link: string | null }>({ tab: isTab(linked) ? linked : "today", link: linked });
  const tab: Tab = linked !== pickedTab.link && isTab(linked) ? linked : pickedTab.tab;
  const setTab = (next: Tab) => {
    if (linked) window.history.replaceState(null, "", window.location.pathname);
    setPickedTab({ tab: next, link: null });
  };
  const [date, setDate] = useState(today);
  const [pickedMode, setMode] = useState<Mode | null>(null);
  const mode: Mode = pickedMode ?? (wide ? "week" : "day");
  const [childId, setChildId] = useState("");
  const [entryDraft, setEntryDraft] = useState<EntryDraft | null>(null);
  const [childDraft, setChildDraft] = useState<Child | null>(null);
  const [dialog, setDialog] = useState<"copy" | "template" | null>(null);
  const [healthDraft, setHealthDraft] = useState<HealthDraft | null>(null);
  const [section, setSection] = useState<HealthSection>("growth");
  const [devSection, setDevSection] = useState<DevSection>("overview");
  const [devDraft, setDevDraft] = useState<DevDraft | null>(null);
  const [viewer, setViewer] = useState<ViewerItem | null>(null);
  const [report, setReport] = useState<ReportRequest | null>(null);
  const [backup, setBackup] = useState(false);

  // Coming back from "new expense" on Transactions opens its allocation once.
  const [expenseDialog, setExpenseDialog] = useState<ExpenseDialog | null>(() => {
    const txId = params.get("link");
    return txId ? { type: "allocate", txId, childId: params.get("familyChild") ?? undefined, recordId: params.get("familyRecord") ?? undefined } : null;
  });
  const [expenseFilter, setExpenseFilter] = useState<ExpenseFilter>(() => ({ period: "month", custom: periodRange("month", today, { from: today, to: today }), childId: "" }));
  const week = weekDates(date);
  const visible = tab === "plan" && mode === "month" ? monthDates(date) : [...week, addDays(date, 7)];
  const data = useFamilyCare(userId, [visible[0], visible[visible.length - 1], today, addDays(today, 7)].map(yearOf));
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
  const shownKids = library?.children.filter(c => selectedChild ? c.id === selectedChild : !c.archived) ?? [];
  const oneChild = selectedChild ? [selectedChild] : active.length === 1 ? [active[0].id] : [];
  const healthEntries = Object.values(data.health).flatMap(row => row.document.entries);
  const openHealth = (healthKind: HealthDraft["kind"], extra?: Partial<HealthDraft>) => {
    data.clearError();
    // Measuring is usually done for everyone at once; a child left blank is simply skipped.
    setHealthDraft({ kind: healthKind, childIds: healthKind === "growth" || healthKind === "vaccine" ? shownKids.map(c => c.id) : oneChild, ...extra });
  };
  const openDev: OpenDev = draft => {
    data.clearError(); setViewer(null);
    setDevDraft({ childIds: oneChild, ...draft } as DevDraft);
  };
  const editChild = (child: Child) => { data.clearError(); setChildDraft(child); };
  // Finance rows are read only where something shows money.
  const finance = useChildFinance(tab === "today" || tab === "profiles" || tab === "expenses" || Boolean(expenseDialog || data.expenses?.links.length || data.expenses?.funds.length));
  // Remember the child category found by name, so renaming it later changes nothing.
  const expenseDoc = data.expenses, financeScope = finance.scope, updateExpenses = data.updateExpenses;
  const rootId = expenseDoc && finance.data && financeScope ? childCategory(expenseDoc, financeScope, finance.data.categories)?.id : undefined;
  const unsavedRoot = rootId && !expenseDoc?.roots?.some(r => r.scope === financeScope && r.id === rootId) ? `${financeScope}|${rootId}` : "";
  const savedRoot = useRef("");
  useEffect(() => {
    if (!unsavedRoot || savedRoot.current === unsavedRoot) return;
    savedRoot.current = unsavedRoot;
    void updateExpenses(d => setChildCategory(d, financeScope!, rootId!));
  }, [unsavedRoot, financeScope, rootId, updateExpenses]);
  const openExpense = (dialog: ExpenseDialog) => { data.clearError(); setExpenseDialog(dialog); };
  const closeExpense = () => {
    if (params.get("link")) window.history.replaceState(null, "", `${window.location.pathname}?tab=expenses`);
    setExpenseDialog(null); data.clearError();
  };
  // Keeps the bell and the planner calendar in step with what was just saved.
  useEffect(() => {
    if (data.library && data.healthLoaded) publishFamily(userId, data.library.children, Object.values(data.health).flatMap(row => row.document.entries));
  }, [userId, data.library, data.health, data.healthLoaded]);
  /** Report actions for what is on screen; each only preselects the report center. */
  const reportActions = (): [string, ReportRequest][] => {
    const childId = selectedChild;
    switch (tab) {
      case "plan": return [["Xuất thực đơn", { type: "meals", childId, anchor: date, preset: mode === "month" ? "month" : mode === "day" ? "day" : "week" }]];
      case "health": return section === "growth"
        ? [["Xuất biểu đồ tăng trưởng", { type: "health", childId, sections: ["measurements", "charts"] }], ["Xuất hồ sơ sức khỏe", { type: "health", childId }]]
        : [["Xuất hồ sơ sức khỏe", { type: "health", childId }]];
      case "vaccines": return [["Xuất lịch sử tiêm chủng", { type: "vaccine", childId }]];
      case "development": return [["Xuất cột mốc", { type: "development", childId, sections: ["milestones"] }], ["Tổng kết kỷ niệm", { type: "development", childId, sections: ["memories", "photos"] }]];
      case "expenses": return [["Xuất báo cáo chi phí", { type: "expense", childId: expenseFilter.childId === "shared" ? "" : expenseFilter.childId, preset: expenseFilter.period === "quarter" || expenseFilter.period === "year" ? expenseFilter.period : "month" }]];
      case "profiles": return [["Xuất hồ sơ bé", { type: "profile", childId }]];
      case "foods": return [];
      default: return [["Báo cáo", { type: "profile", childId }]];
    }
  };
  const openDay = (day: string) => { setDate(day); setMode("day"); setTab("plan"); };

  if (data.loadError) return <section className={PANEL + " grid gap-3"} data-family-care={data.notReady ? "not-ready" : "error"}>
    <SaveError message={data.loadError} />
    {data.notReady && <p className="text-sm text-slate-600">Quản trị viên cần chạy migration cơ sở dữ liệu cho tính năng này. Dữ liệu tài chính của bạn không bị ảnh hưởng.</p>}
    <button type="button" className={SECONDARY + " justify-self-start"} onClick={data.reload}><RefreshCw size={16} />Thử lại</button>
  </section>;
  if (!library) return <Skeleton />;

  const loaded = visible.every(day => data.meals[yearOf(day)]);
  const needChild = <Empty title="Chưa có hồ sơ bé"><p className="text-sm text-slate-500">Thêm hồ sơ để lập thực đơn, theo dõi sức khỏe, tiêm chủng và phát triển.</p>
    <button type="button" className={PRIMARY} onClick={() => setChildDraft(newChild())}><Plus size={16} />Thêm bé</button></Empty>;
  const viewProps = { data, entries, childId: selectedChild, actions };

  return <RecordCostProvider value={recordCost(data, finance, (dialog, closeForm) => { closeForm(); openExpense(dialog); })}><div className="mx-auto grid w-full min-w-0 max-w-[100rem] gap-3" data-family-care="ready">
    <header className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white" data-family-header>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-2 sm:px-4">
        <p className="min-w-0 break-words text-sm font-bold text-slate-900 sm:text-base">{WEEKDAY_LONG[weekdayOf(today)]}, {fullDate(today)}</p>
        <div className="ml-auto flex min-w-0 flex-wrap justify-end gap-1 empty:hidden sm:order-3 sm:ml-0" data-report-actions-bar>
          {active.length > 0 && reportActions().map(([label, request]) => <button key={label} type="button" className={REPORT_BUTTON} onClick={() => setReport(request)}><FileText size={16} />{label}</button>)}
          {tab === "profiles" && <button type="button" className={REPORT_BUTTON} onClick={() => setBackup(true)}><DatabaseBackup size={16} />Sao lưu dữ liệu</button>}
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-1 sm:order-2 sm:ml-auto">
          {tab !== "expenses" && <div className="flex min-w-0 gap-0 overflow-x-auto overscroll-x-contain p-0.5 sm:gap-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Chọn bé">
            <button type="button" className={pill(!selectedChild)} aria-pressed={!selectedChild} aria-label="Tất cả các bé" onClick={() => setChildId("")}>Tất cả</button>
            {active.map(child => <button key={child.id} type="button" className={pill(selectedChild === child.id)} aria-pressed={selectedChild === child.id} onClick={() => setChildId(child.id)}>
              <Avatar child={child} images={data.images} size="size-6" />{child.nickname}
            </button>)}
          </div>}
          <button type="button" className={ICON_BUTTON + " border border-dashed border-slate-300"} aria-label="Thêm bé" title="Thêm bé" disabled={library.children.length >= LIMITS.children} onClick={() => setChildDraft(newChild())}><UserRoundPlus size={18} /></button>
        </div>
      </div>
      <TabBar tabs={TABS} tones={TAB_TONES} value={tab} onChange={setTab} label="Chăm sóc con cái" />
    </header>
    {!entryDraft && !childDraft && !dialog && !healthDraft && !devDraft && !expenseDialog && tab !== "foods" && <SaveError message={data.error} onDismiss={data.clearError} />}
    {data.saving && <p role="status" className="text-xs font-semibold text-blue-700">Đang lưu…</p>}

    {tab === "today" && (!active.length ? needChild : <div className="@container grid min-w-0 grid-cols-1 gap-3" data-care-dashboard>
      {!data.healthLoaded ? <Skeleton /> : <>
        <ChildOverview entries={healthEntries} kids={shownKids} images={data.images} today={today} onProfile={id => { setChildId(id); setTab("profiles"); }}
          onMeasure={id => openHealth("growth", { childIds: [id] })} />
        <HealthShortcuts open={openHealth} />
      </>}
      {/* Phones read one column by `order`; wide screens split into main and supporting columns. */}
      <div className="grid min-w-0 grid-cols-1 gap-3 @min-[58rem]:grid-cols-12 @min-[58rem]:items-start">
        <div className="contents @min-[58rem]:col-span-8 @min-[58rem]:grid @min-[58rem]:min-w-0 @min-[58rem]:grid-cols-1 @min-[58rem]:gap-3">
        <section className="order-2 @min-[58rem]:order-none grid min-w-0 grid-cols-1 content-start overflow-hidden rounded-2xl border border-slate-200 bg-white" data-today-menu>
          <div className="border-b border-slate-100 px-3 sm:px-4">
            <CardTitle icon={UtensilsCrossed} tone="text-(--fc-meals)" title="Thực đơn hôm nay">
              <button type="button" className={LINK + " -mr-2"} aria-label="Xem tất cả thực đơn" onClick={() => { setDate(today); setTab("plan"); }}>Xem tất cả</button>
            </CardTitle>
          </div>
          {!data.meals[yearOf(today)] ? <Skeleton /> : <DayMeals bare date={today} {...viewProps} />}
        </section>
        {data.development && <div className="order-4 grid min-w-0 grid-cols-1 @min-[58rem]:order-none"><TodayMilestones data={data} entries={data.development} kids={shownKids} everyone={library.children} open={openDev} view={setViewer}
          onMore={() => { setDevSection("timeline"); setTab("development"); }} /></div>}
        </div>
        <div className="contents @min-[58rem]:col-span-4 @min-[58rem]:grid @min-[58rem]:min-w-0 @min-[58rem]:grid-cols-1 @min-[58rem]:gap-3">
          {data.healthLoaded && <div className="order-1 grid min-w-0 grid-cols-1 @min-[58rem]:order-none"><Appointments entries={healthEntries} kids={shownKids} today={today} open={openHealth} limit={3} onMore={() => setTab("vaccines")} /></div>}
          <div className="order-3 grid min-w-0 grid-cols-1 @min-[58rem]:order-none"><TodayExpenses data={data} finance={finance} kids={shownKids} today={today} onMore={() => { setExpenseFilter(f => ({ ...f, period: "month", childId: selectedChild })); setTab("expenses"); }} /></div>
        </div>
      </div>
    </div>)}

    {tab === "plan" && (!active.length ? needChild : <div className="grid min-w-0 gap-2">
      <div className={PANEL + " flex min-w-0 flex-wrap items-center justify-between gap-2 p-2!"}>
        <Segmented label="Chế độ xem" options={MODES} value={mode} onChange={setMode} />
        <DateNav date={date} today={today} onChange={setDate}
          label={mode === "day" ? `${WEEKDAY_LONG[weekdayOf(date)]}, ${fullDate(date)}` : mode === "week" ? `${shortDate(week[0])} – ${shortDate(week[6])}/${week[6].slice(0, 4)}` : `Tháng ${Number(date.slice(5, 7))}/${date.slice(0, 4)}`}
          step={direction => mode === "month" ? addMonths(date, direction) : addDays(date, direction * (mode === "week" ? 7 : 1))} />
        <div className="flex min-w-0 flex-wrap gap-1">
          <button type="button" className={LINK} onClick={() => { data.clearError(); setDialog("copy"); }}><Copy size={16} />Sao chép</button>
          <button type="button" className={LINK} onClick={() => { data.clearError(); setDialog("template"); }}><LayoutTemplate size={16} />Mẫu</button>
          <button type="button" className={PRIMARY} onClick={() => actions.onAdd(date, "lunch")}><Plus size={16} />Thêm món</button>
        </div>
      </div>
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
      <p className="text-xs text-slate-500">Kéo (điện thoại: nhấn giữ) hoặc chạm vào món để đổi ngày, bữa và thứ tự.</p>
    </div>)}

    {tab === "health" && (!active.length ? needChild : !data.healthLoaded ? <Skeleton />
      : <HealthTab section={section} onSection={setSection} childId={selectedChild} entries={healthEntries} kids={shownKids} everyone={library.children} images={data.images} today={today} open={openHealth} />)}

    {tab === "vaccines" && (!active.length ? needChild : !data.healthLoaded ? <Skeleton />
      : <VaccineTab entries={healthEntries} kids={shownKids} everyone={library.children} today={today} open={openHealth} />)}

    {tab === "development" && (!active.length ? needChild : !data.development ? <Skeleton />
      : <DevelopmentTab data={data} entries={data.development} kids={shownKids} everyone={library.children} today={today} section={devSection} onSection={setDevSection} open={openDev} view={setViewer} onEditChild={editChild} />)}

    {tab === "expenses" && <ExpenseTab userId={userId} data={data} finance={finance} kids={library.children} images={data.images} today={today} filter={expenseFilter} onFilter={setExpenseFilter} open={openExpense} />}

    {tab === "foods" && <FoodLibrary data={data} />}
    {tab === "profiles" && <ChildProfiles data={data} childId={selectedChild} entries={data.healthLoaded ? healthEntries : null} today={today} onOpen={setTab} onEdit={editChild} development={data.development}
      onDevelopment={(id, next) => { setChildId(id); setDevSection(next); setTab("development"); }}
      expenses={child => <ProfileExpenses child={child} data={data} finance={finance} today={today} onOpen={id => { setExpenseFilter(f => ({ ...f, childId: id })); setTab("expenses"); }} />} />}

    {entryDraft && <EntryDialog key={entryDraft.entry.id} draft={entryDraft} data={data} entries={entries} onClose={() => { setEntryDraft(null); data.clearError(); }} />}
    {childDraft && <ChildEditor key={childDraft.id} child={childDraft} data={data} onClose={() => { setChildDraft(null); data.clearError(); }} />}
    {healthDraft && <HealthDialog key={healthDraft.entry?.id ?? healthDraft.kind} draft={healthDraft} data={data} entries={healthEntries} onClose={() => { setHealthDraft(null); data.clearError(); }} />}
    {devDraft && data.development && <DevelopmentDialog key={devDraft.entry?.id ?? devDraft.kind} draft={devDraft} data={data} entries={data.development} onClose={() => { setDevDraft(null); data.clearError(); }} />}
    {expenseDialog && <ExpenseDialogs dialog={expenseDialog} data={data} finance={finance} kids={library.children} entries={healthEntries} open={openExpense} onClose={closeExpense} />}
    {viewer && <PhotoViewer item={viewer} data={data} onClose={() => setViewer(null)} />}
    {report && <ReportCenter request={report} data={data} kids={library.children} today={today} onClose={() => setReport(null)} />}
    {backup && <BackupDialog userId={userId} today={today} onClose={() => setBackup(false)} />}
    {dialog === "copy" && <CopyDialog data={data} date={date} onClose={() => { setDialog(null); data.clearError(); }} />}
    {dialog === "template" && <TemplateDialog data={data} date={date} onClose={() => { setDialog(null); data.clearError(); }} />}
  </div></RecordCostProvider>;
}

export default function FamilyCareWorkspace() {
  const { user, loading } = useAuth();
  useSuppressGlobalFabsWhileOpen(true);
  if (loading) return <Skeleton />;
  if (!user) return <p className={PANEL + " text-sm text-slate-600"}>Đăng nhập để xem dữ liệu gia đình.</p>;
  return <Workspace key={user.id} userId={user.id} />;
}
