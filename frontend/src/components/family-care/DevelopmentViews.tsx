"use client";

/* eslint-disable @next/next/no-img-element -- private data: nothing for the image optimiser to fetch */
import { useState } from "react";
import { BookImage, Eye, EyeOff, Footprints, Hand, Lightbulb, MessageCircle, Plus, Smile, Star, Utensils, type LucideIcon } from "lucide-react";
import { fullDate, shortDate, type Child } from "@/src/lib/family-care/familyCare";
import { ageText } from "@/src/lib/family-care/healthLog";
import {
  categoryLabel, correctedAge, DEV_CATEGORIES, hiddenTemplates, memoriesOf, MILESTONE_STATUSES, milestoneDate, milestonesOf,
  recentAchieved, statusName, timeline, upsertDevelopment, removeDevelopment, type DevEntry, type Memory, type Milestone, type MilestoneStatus,
} from "@/src/lib/family-care/development";
import { AGE_GROUPS, MILESTONE_TEMPLATES, TEMPLATE_SOURCE, type AgeGroup } from "@/src/lib/family-care/milestoneTemplates";
import type { FamilyCareData } from "@/src/lib/family-care/useFamilyCare";
import { useThumbs, type DevDraft, type ViewerItem } from "./DevelopmentDialogs";
import { ChildBadge } from "./HealthViews";
import { Avatar, CHILD_TONES, chip, Empty, Field, FIELD, ICON_BUTTON, LINK, PANEL, PRIMARY, SECONDARY, Segmented } from "./shared";

export const DEV_SECTIONS = [["overview", "Tổng quan"], ["timeline", "Dòng thời gian"], ["album", "Album"], ["ideas", "Gợi ý quan sát"]] as const;
export type DevSection = typeof DEV_SECTIONS[number][0];
export type OpenDev = (draft: { kind: "milestone" | "memory" } & Partial<DevDraft>) => void;

const LOOKS: Record<string, { icon: LucideIcon; tone: string }> = {
  gross: { icon: Footprints, tone: "bg-emerald-50 text-emerald-700" }, fine: { icon: Hand, tone: "bg-blue-50 text-blue-700" },
  language: { icon: MessageCircle, tone: "bg-violet-50 text-violet-700" }, cognitive: { icon: Lightbulb, tone: "bg-amber-50 text-amber-700" },
  social: { icon: Smile, tone: "bg-pink-50 text-pink-700" }, selfcare: { icon: Utensils, tone: "bg-slate-100 text-slate-700" },
};
const look = (category: string) => LOOKS[category] ?? { icon: Star, tone: "bg-slate-100 text-slate-700" };
function CategoryIcon({ category }: { category: string }) {
  const { icon: Icon, tone } = look(category);
  return <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tone}`} aria-hidden="true"><Icon size={16} /></span>;
}

/** Chronological age, and the corrected age of a child born early while it still applies. */
export function AgeLines({ child, today, onEditChild }: { child: Child; today: string; onEditChild: (child: Child) => void }) {
  const corrected = correctedAge(child, today);
  return <div className="grid min-w-0 gap-0.5 text-xs text-slate-600" data-age={corrected.kind}>
    <p className="break-words">{child.birthDate ? <><span className="font-semibold">Tuổi thực:</span> {ageText(child.birthDate, today) || "Chưa đến ngày sinh"}</> : "Chưa nhập ngày sinh"}</p>
    {corrected.kind === "corrected" && <p className="break-words"><span className="font-semibold">Tuổi hiệu chỉnh:</span> {ageText(corrected.from, today)} (sinh sớm {corrected.weeksEarly} tuần{corrected.daysEarly ? ` ${corrected.daysEarly} ngày` : ""})</p>}
    {corrected.kind === "before-due" && <p className="break-words"><span className="font-semibold">Tuổi hiệu chỉnh:</span> chưa đến ngày dự sinh (còn {corrected.weeksLeft} tuần)</p>}
    {corrected.kind === "missing" && <>
      {child.birthDate && <p className="break-words text-slate-500">Nếu bé sinh non, bổ sung tuổi thai lúc sinh để xem tuổi hiệu chỉnh.</p>}
      <button type="button" className={LINK + " relative justify-self-start px-0!"} onClick={() => onEditChild(child)}>Cập nhật hồ sơ {child.nickname}</button>
    </>}
  </div>;
}

function MilestoneRow({ item, kids, data, onOpen, onPhotos, withChild = true, flat = false, brief = false }: {
  item: Milestone; kids: readonly Child[]; data: FamilyCareData; onOpen: () => void; onPhotos: () => void; withChild?: boolean; flat?: boolean; brief?: boolean;
}) {
  const child = kids.find(c => c.id === item.childId);
  const photo = data.images[item.photoIds[0]];
  const date = milestoneDate(item);
  return <li className={`flex min-w-0 items-stretch gap-2 ${flat ? "py-2" : "rounded-xl border border-slate-200 bg-white p-2"}`} data-milestone={item.status}>
    <button type="button" className="flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-blue-500" onClick={onOpen}>
      {withChild && child ? <Avatar child={child} images={data.images} size="size-8" /> : <CategoryIcon category={item.category} />}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="break-words text-sm font-bold text-slate-900">{item.name}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
          {withChild && <ChildBadge id={item.childId} kids={[...kids]} />}
          <span className={`rounded-md px-1.5 py-0.5 font-semibold ${look(item.category).tone}`}>{categoryLabel(item.category)}</span>
          <span className="tabular-nums">{date ? fullDate(date) : ""}</span>
          {!brief && <span>{statusName(item.status)}</span>}
        </span>
        {item.note && !brief && <span className={`break-words text-xs text-slate-600 ${flat ? "line-clamp-1" : "whitespace-pre-wrap"}`}>{item.note}</span>}
      </span>
    </button>
    {item.photoIds.length > 0 && <button type="button" className={`${brief ? "size-11" : "size-14"} shrink-0 self-start overflow-hidden rounded-lg bg-slate-100`} aria-label={`Xem ảnh ${item.name}`} onClick={onPhotos}>
      {photo && <img src={photo} alt="" loading="lazy" decoding="async" className="size-full object-cover" />}
    </button>}
  </li>;
}

export function MemoryGrid({ items, data, kids, onOpen }: { items: Memory[]; data: FamilyCareData; kids: readonly Child[]; onOpen: (memory: Memory) => void }) {
  useThumbs(data, items.map(m => m.photoIds[0] ?? ""));
  return <ul className="grid min-w-0 grid-cols-1 gap-2 min-[340px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6" data-memory-grid>
    {items.map(memory => { const photo = data.images[memory.photoIds[0]]; return <li key={memory.id} className="min-w-0">
      <button type="button" className="grid w-full min-w-0 content-start overflow-hidden rounded-2xl border border-slate-200 bg-white text-left focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => onOpen(memory)} data-memory={memory.id}>
        <span className="relative flex aspect-[4/3] w-full items-center justify-center bg-slate-100 text-slate-400">
          {photo ? <img src={photo} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : <BookImage size={22} aria-hidden="true" />}
          {memory.photoIds.length > 1 && <span className="absolute right-1 bottom-1 rounded-md bg-slate-950/70 px-1.5 text-xs text-white">{memory.photoIds.length} ảnh</span>}
        </span>
        <span className="grid min-w-0 gap-1 p-2">
          <span className="break-words text-sm font-bold text-slate-900">{memory.title}</span>
          <span className="text-xs tabular-nums text-slate-500">{fullDate(memory.date)}{memory.category && " · " + memory.category}</span>
          <span className="flex min-w-0 flex-wrap gap-1">{memory.childIds.map(id => <ChildBadge key={id} id={id} kids={[...kids]} />)}</span>
        </span>
      </button>
    </li>; })}
  </ul>;
}

type Shared = { data: FamilyCareData; entries: DevEntry[]; kids: Child[]; everyone: Child[]; today: string; open: OpenDev; view: (item: ViewerItem) => void };

/** Opens pictures when there are any, the form otherwise. */
export function useOpeners({ entries, open, view }: Pick<Shared, "entries" | "open" | "view">) {
  const editMilestone = (entry: Milestone) => open({ kind: "milestone", entry, childIds: [entry.childId] });
  const editMemory = (entry: Memory) => open({ kind: "memory", entry, childIds: entry.childIds });
  return {
    editMilestone,
    milestonePhotos: (m: Milestone) => view({ title: m.name, date: milestoneDate(m), text: m.note, category: m.category, photoIds: m.photoIds, onEdit: () => editMilestone(m) }),
    memory: (m: Memory) => m.photoIds.length ? view({ linked: entries.find((e): e is Milestone => e.kind === "milestone" && e.id === m.milestoneId)?.name, title: m.title, date: m.date, text: m.description, category: m.category, photoIds: m.photoIds, onEdit: () => editMemory(m) }) : editMemory(m),
  };
}

function Overview({ data, entries, kids, everyone, today, open, view, onSection, onEditChild }: Shared & { onSection: (s: DevSection) => void; onEditChild: (child: Child) => void }) {
  const openers = useOpeners({ entries, open, view });
  const memories = memoriesOf(entries, kids.map(c => c.id)).slice(0, 6);
  useThumbs(data, kids.flatMap(c => recentAchieved(entries, [c.id], 3).map(m => m.photoIds[0] ?? "")));
  return <div className="grid min-w-0 gap-3">
    <div className="grid min-w-0 gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
      {kids.map(child => {
        const own = milestonesOf(entries, [child.id]);
        const recent = recentAchieved(entries, [child.id], 3);
        // Only the areas with something recorded; the standard ones keep their order.
        const order = DEV_CATEGORIES.map(([key]) => key as string);
        const categories = [...order.filter(c => own.some(m => m.category === c)), ...new Set(own.map(m => m.category).filter(c => !order.includes(c)))];
        return <article key={child.id} className="grid min-w-0 grid-cols-1 content-start overflow-hidden rounded-2xl border border-slate-200 bg-white" data-development-child={child.id}>
          <div className={`h-1 ${CHILD_TONES[child.color].dot}`} aria-hidden="true" />
          <div className="grid min-w-0 grid-cols-1 gap-3 p-3 sm:p-4">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar child={child} images={data.images} size="size-12" />
              <div className="min-w-0 flex-1"><h3 className="break-words text-lg font-extrabold text-slate-900">{child.nickname}</h3><AgeLines child={child} today={today} onEditChild={onEditChild} /></div>
            </div>
            {recent.length > 0 ? <div className="grid min-w-0 grid-cols-1 gap-2">
              <h4 className="text-xs font-bold text-slate-800">Cột mốc mới nhất</h4>
              <ul className="grid min-w-0 grid-cols-1 divide-y divide-slate-100">{recent.map(m => <MilestoneRow flat key={m.id} item={m} kids={everyone} data={data} withChild={false} onOpen={() => openers.editMilestone(m)} onPhotos={() => openers.milestonePhotos(m)} />)}</ul>
            </div> : <p className="text-xs text-slate-500">Chưa ghi nhận cột mốc thành thạo nào.</p>}
            {categories.length > 0 && <div className="grid min-w-0 grid-cols-1 items-start gap-x-3 border-t border-slate-100 pt-1 min-[360px]:grid-cols-2">
              {categories.map(category => {
                const rows = own.filter(m => m.category === category);
                return <details key={category} className="min-w-0" data-category={category}>
                  <summary className="flex min-h-11 min-w-0 cursor-pointer list-none items-center gap-2 py-1 [&::-webkit-details-marker]:hidden">
                    <CategoryIcon category={category} />
                    <span className="min-w-0"><span className="block break-words text-xs font-bold text-slate-800">{categoryLabel(category)}</span>
                      <span className="block text-xs text-slate-500">{rows.length} ghi nhận</span></span>
                  </summary>
                  <ul className="grid gap-1 pb-2">{rows.map(m => <li key={m.id}>
                    <button type="button" className="min-h-11 w-full break-words rounded-lg bg-slate-50 px-2 py-1 text-left text-xs text-slate-700 hover:bg-slate-100" onClick={() => openers.editMilestone(m)}>
                      <span className="block font-semibold">{m.name}</span><span className="text-slate-500">{statusName(m.status)}{milestoneDate(m) && " · " + shortDate(milestoneDate(m))}</span>
                    </button></li>)}</ul>
                </details>;
              })}
            </div>}
            <button type="button" className={LINK + " -ml-2 justify-self-start"} onClick={() => open({ kind: "milestone", childIds: [child.id] })}><Plus size={16} />Cột mốc cho {child.nickname}</button>
          </div>
        </article>;
      })}
    </div>
    <section className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">Kỷ niệm gần đây</h2>
        {memories.length > 0 && <button type="button" className={SECONDARY} onClick={() => onSection("album")}>Mở album</button>}
      </div>
      {memories.length ? <MemoryGrid items={memories} data={data} kids={everyone} onOpen={openers.memory} /> : <p className="text-xs text-slate-500">Chưa có kỷ niệm nào.</p>}
    </section>
  </div>;
}

function Timeline({ data, entries, kids, everyone, open, view }: Shared) {
  const openers = useOpeners({ entries, open, view });
  const [filter, setFilter] = useState({ year: "", month: "", category: "", status: "" as MilestoneStatus | "", oldestFirst: false });
  const [limit, setLimit] = useState(30);
  const ids = kids.map(c => c.id);
  const all = milestonesOf(entries, ids).filter(m => milestoneDate(m));
  const years = [...new Set(all.map(m => milestoneDate(m).slice(0, 4)))].sort().reverse();
  const categories = [...new Set(all.map(m => m.category))];
  const groups = timeline(entries, ids, filter);
  const shown = groups.flatMap(g => g.items).slice(0, limit);
  useThumbs(data, shown.map(m => m.photoIds[0] ?? ""));
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  const select = (label: string, key: "year" | "month" | "category" | "status", options: [string, string][]) => <Field label={label}>
    <select className={FIELD} value={filter[key]} onChange={e => setFilter(f => ({ ...f, [key]: e.target.value }))}>
      <option value="">Tất cả</option>{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
    </select></Field>;
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-timeline>
    <div className={PANEL + " grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-5"}>
      {select("Năm", "year", years.map(y => [y, y]))}
      {select("Tháng", "month", Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, "0"), `Tháng ${i + 1}`]))}
      {select("Nhóm", "category", categories.map(c => [c, categoryLabel(c)]))}
      {select("Trạng thái", "status", MILESTONE_STATUSES.filter(([key]) => key !== "not-yet").map(([k, v]) => [k, v]))}
      <Field label="Sắp xếp"><select className={FIELD} value={filter.oldestFirst ? "old" : "new"} onChange={e => setFilter(f => ({ ...f, oldestFirst: e.target.value === "old" }))}><option value="new">Mới nhất</option><option value="old">Cũ nhất</option></select></Field>
    </div>
    {!total ? <Empty title={all.length ? "Không có cột mốc khớp bộ lọc" : "Chưa có cột mốc nào được ghi nhận"} />
      : groups.map(group => { const rows = group.items.filter(m => shown.includes(m)); return rows.length > 0 && <section key={group.month} className="grid min-w-0 grid-cols-1 gap-2" data-month={group.month}>
        <h3 className="text-xs font-bold text-slate-500">Tháng {Number(group.month.slice(5))}/{group.month.slice(0, 4)}</h3>
        <ol className="grid min-w-0 grid-cols-1 gap-2 border-l-2 border-slate-200 pl-3 xl:grid-cols-2">{rows.map(m => <MilestoneRow key={m.id} item={m} kids={everyone} data={data} onOpen={() => openers.editMilestone(m)} onPhotos={() => openers.milestonePhotos(m)} />)}</ol>
      </section>; })}
    {total > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 30)}>Xem thêm ({total - limit})</button>}
  </div>;
}

function Album({ data, entries, kids, everyone, open, view }: Shared) {
  const openers = useOpeners({ entries, open, view });
  const [limit, setLimit] = useState(24);
  const items = memoriesOf(entries, kids.map(c => c.id));
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-album>
    {!items.length ? <Empty title="Album còn trống"><p className="text-sm text-slate-500">Lưu lại những khoảnh khắc đáng nhớ của các bé.</p></Empty>
      : <MemoryGrid items={items.slice(0, limit)} data={data} kids={everyone} onOpen={openers.memory} />}
    {items.length > limit && <button type="button" className={SECONDARY + " justify-self-center"} onClick={() => setLimit(n => n + 24)}>Xem thêm ({items.length - limit})</button>}
  </div>;
}

function Ideas({ data, entries, kids, open }: Shared) {
  const [group, setGroup] = useState<AgeGroup>("0-6");
  const [showHidden, setShowHidden] = useState(false);
  const hidden = hiddenTemplates(entries);
  const rows = MILESTONE_TEMPLATES.filter(t => t.group === group && hidden.has(t.id) === showHidden);
  const toggle = (id: string) => data.saveRecords(current => hidden.has(id) ? removeDevelopment(current, id) : upsertDevelopment(current, [{ id, kind: "hidden" }]));
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-ideas>
    <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
      Tài liệu tham khảo, dịch rút gọn không chính thức từ <a className="font-semibold text-blue-700 underline" href={TEMPLATE_SOURCE.url} target="_blank" rel="noopener noreferrer">{TEMPLATE_SOURCE.name}</a> (bản cập nhật {TEMPLATE_SOURCE.updated}).
      Mỗi mốc tuổi của CDC là điều phần lớn trẻ (từ 75%) làm được ở tuổi đó. Đây không phải yêu cầu bắt buộc hay công cụ sàng lọc; nếu lo lắng, hãy trao đổi với bác sĩ. CDC không bảo trợ ứng dụng này.
    </p>
    <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label="Nhóm tuổi">
      {AGE_GROUPS.map(([key, label]) => <button key={key} type="button" className={chip(group === key)} aria-pressed={group === key} onClick={() => setGroup(key)}>{label}</button>)}
      <button type="button" className={chip(showHidden)} aria-pressed={showHidden} onClick={() => setShowHidden(v => !v)}>{showHidden ? <Eye size={15} /> : <EyeOff size={15} />}Đã ẩn ({hidden.size})</button>
    </div>
    {!rows.length ? <Empty title={showHidden ? "Không có gợi ý nào bị ẩn ở nhóm này" : "Bạn đã ẩn hết gợi ý ở nhóm này"} />
      : <ul className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-2">{rows.map(t => <li key={t.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2" data-template={t.id}>
        <CategoryIcon category={t.category} />
        <span className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-40"><span className="block break-words text-sm font-semibold text-slate-900">{t.name}</span>
          <span className="block text-xs text-slate-500">{categoryLabel(t.category)} · <a className="underline" href={t.url} target="_blank" rel="noopener noreferrer">mốc {t.month} tháng của CDC</a></span></span>
        <button type="button" className={SECONDARY} disabled={data.saving} onClick={() => { void toggle(t.id); }}>{showHidden ? "Hiện lại" : "Ẩn"}</button>
        {!showHidden && <button type="button" className={SECONDARY} onClick={() => open({ kind: "milestone", childIds: kids.length === 1 ? [kids[0].id] : [], preset: { name: t.name, category: t.category } })}>Ghi nhận</button>}
      </li>)}</ul>}
  </div>;
}

export default function DevelopmentTab({ section, onSection, onEditChild, ...shared }: Shared & { section: DevSection; onSection: (s: DevSection) => void; onEditChild: (child: Child) => void }) {
  const ids = shared.kids.map(c => c.id);
  return <div className="grid min-w-0 grid-cols-1 gap-3" data-development>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <Segmented label="Phân mục phát triển" options={DEV_SECTIONS} value={section} onChange={onSection} />
      <div className="flex min-w-0 flex-wrap gap-2">
        <button type="button" className={PRIMARY} onClick={() => shared.open({ kind: "milestone", childIds: ids.length === 1 ? ids : [] })}><Plus size={16} />Thêm cột mốc</button>
        <button type="button" className={LINK} onClick={() => shared.open({ kind: "memory", childIds: ids })}><BookImage size={16} />Thêm kỷ niệm</button>
      </div>
    </div>
    {section === "overview" ? <Overview {...shared} onSection={onSection} onEditChild={onEditChild} />
      : section === "timeline" ? <Timeline {...shared} /> : section === "album" ? <Album {...shared} /> : <Ideas {...shared} />}
  </div>;
}

/** Stays small when there is nothing to show. */
export function TodayMilestones({ data, entries, kids, everyone, open, view, onMore }: Omit<Shared, "today"> & { onMore: () => void }) {
  const openers = useOpeners({ entries, open, view });
  const ids = kids.map(c => c.id);
  const recent = recentAchieved(entries, ids, 2);
  const memory = recent.length < 2 ? memoriesOf(entries, ids).find(m => m.photoIds.length) : undefined;
  useThumbs(data, [...recent.map(m => m.photoIds[0] ?? ""), memory?.photoIds[0] ?? ""]);
  const photo = memory && data.images[memory.photoIds[0]];
  return <section className={PANEL + " grid grid-cols-1 content-start gap-1"} data-today-milestones>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
      <h2 className="text-sm font-bold text-slate-900">Cột mốc gần đây</h2>
      <div className="flex flex-wrap">
        {recent.length > 0 && <button type="button" className={LINK} onClick={onMore}>Xem tất cả</button>}
        <button type="button" className={ICON_BUTTON} aria-label="Thêm cột mốc" title="Thêm cột mốc" onClick={() => open({ kind: "milestone", childIds: ids.length === 1 ? ids : [] })}><Plus size={18} /></button>
      </div>
    </div>
    {recent.length > 0 || memory ? <ul className="grid min-w-0 grid-cols-1 divide-y divide-slate-100">
      {recent.map(m => <MilestoneRow flat brief key={m.id} item={m} kids={everyone} data={data} onOpen={() => openers.editMilestone(m)} onPhotos={() => openers.milestonePhotos(m)} />)}
      {memory && <li className="min-w-0 py-2"><button type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg text-left" onClick={() => openers.memory(memory)} data-today-memory>
        <span className="size-11 shrink-0 overflow-hidden rounded-lg bg-slate-100">{photo && <img src={photo} alt="" loading="lazy" className="size-full object-cover" />}</span>
        <span className="min-w-0"><span className="block break-words text-sm font-bold text-slate-900">{memory.title}</span><span className="text-xs text-slate-500">Kỷ niệm · {fullDate(memory.date)}</span></span>
      </button></li>}
    </ul> : <p className="text-xs text-slate-500">Chưa ghi nhận cột mốc nào.</p>}
  </section>;
}
