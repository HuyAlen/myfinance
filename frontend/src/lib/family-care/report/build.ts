/** Turns records the parent already entered into a report. It reads only, fills no gaps,
 * and never judges, scores or compares children. */
import { childBudgets, fundView } from "../childMoney";
import { categoryLabel, correctedAge, memoriesOf, milestoneDate, milestonesOf, statusName, type DevEntry } from "../development";
import { amountFor, childCategory, countedRows, expenseRows, groupLabel, inRange, refundFor, summarize, type ExpenseDoc, type ExpenseRow, type Range } from "../expenses";
import { addDays, addMonths, allergyMatches, fullDate, shortDate, slotLabel, slotOrder, weekStart, WEEKDAY_SHORT, type Child, type Food, type MealEntry } from "../familyCare";
import { ageText, byNewest, conditionLabel, formatDelta, formatNumber, METRICS, ofKind, symptomText, type HealthEntry } from "../healthLog";
import { dateOf, instant } from "../stamp";
import type { ChildFinanceData } from "../useChildFinance";
import { isConsult, statusLabel, vaccineStatus, vaccineTitle } from "../vaccination";
import type { Block, Cell, Column, ReportDoc } from "./model";

export const REPORT_TYPES = [
  ["profile", "Hồ sơ tổng hợp"], ["health", "Sức khỏe và tăng trưởng"], ["vaccine", "Lịch sử tiêm chủng"],
  ["development", "Cột mốc phát triển"], ["expense", "Chi phí chăm sóc con"], ["meals", "Thực đơn"], ["annual", "Tổng kết năm"],
] as const;
export type ReportType = typeof REPORT_TYPES[number][0];

export type Section = { key: string; label: string; sensitive?: boolean; off?: boolean };
const s = (key: string, label: string, sensitive = false, off = false): Section => ({ key, label, sensitive, off });
export const SECTIONS: Record<ReportType, Section[]> = {
  // Made to be handed to a clinician: family finances are never part of it.
  profile: [s("identity", "Thông tin bé và tuổi"), s("birth", "Thông tin lúc sinh", true), s("history", "Tiền sử bệnh", true), s("allergies", "Dị ứng", true),
    s("growth", "Số đo mới nhất"), s("visits", "Khám bệnh", true), s("medications", "Thuốc", true), s("vaccines", "Tiêm chủng", true), s("milestones", "Cột mốc phát triển")],
  health: [s("measurements", "Bảng số đo"), s("charts", "Biểu đồ tăng trưởng"), s("symptoms", "Triệu chứng", true), s("episodes", "Đợt bệnh", true),
    s("visits", "Khám và tái khám", true), s("medications", "Đơn thuốc và lần dùng", true)],
  vaccine: [s("done", "Đã tiêm"), s("planned", "Kế hoạch và lịch hẹn"), s("notes", "Ghi chú và phản ứng đã ghi", true)],
  development: [s("milestones", "Cột mốc"), s("memories", "Kỷ niệm"), s("photos", "Ảnh kỷ niệm", true, true)],
  expense: [s("totals", "Tổng và phân bổ"), s("groups", "Theo nhóm chi"), s("trend", "Xu hướng theo tháng"), s("transactions", "Danh sách giao dịch"),
    s("budgets", "Ngân sách"), s("planned", "Chi phí y tế dự kiến", true), s("funds", "Mục tiêu và tiết kiệm", false, true)],
  meals: [s("plan", "Thực đơn"), s("details", "Nguyên liệu và ghi chú"), s("allergies", "Cảnh báo dị ứng", true)],
  annual: [s("growth", "Thay đổi tăng trưởng", true), s("vaccines", "Tiêm chủng", true), s("visits", "Khám bệnh", true), s("milestones", "Cột mốc"),
    s("memories", "Kỷ niệm"), s("photos", "Ảnh kỷ niệm", true, true), s("expenses", "Chi phí", true), s("budgets", "Ngân sách", true), s("funds", "Mục tiêu tài chính", true)],
};
export const defaultSections = (type: ReportType) => SECTIONS[type].filter(x => !x.off).map(x => x.key);

export const RANGE_PRESETS = [["day", "Ngày"], ["week", "Tuần"], ["month", "Tháng"], ["quarter", "Quý"], ["3m", "3 tháng gần đây"], ["6m", "6 tháng gần đây"],
  ["12m", "12 tháng gần đây"], ["year", "Năm"], ["all", "Toàn bộ"], ["custom", "Tùy chọn"]] as const;
export type RangePreset = typeof RANGE_PRESETS[number][0];
export const PRESETS: Record<ReportType, RangePreset[]> = {
  profile: ["all", "12m", "year", "custom"], health: ["12m", "3m", "6m", "year", "all", "custom"], vaccine: ["all", "year", "12m", "custom"],
  development: ["all", "year", "12m", "custom"], expense: ["month", "quarter", "year", "all", "custom"], meals: ["week", "day", "month"], annual: ["year"],
};
export const ALL_TIME: Range = { from: "1900-01-01", to: "2999-12-31" };

/** `anchor` picks the day, week, month, quarter or year; "recent" presets end today. */
export function reportRange(preset: RangePreset, anchor: string, today: string, custom: Range): Range {
  const month = `${anchor.slice(0, 7)}-01`;
  const span = (from: string, months: number) => ({ from, to: addDays(addMonths(from, months), -1) });
  switch (preset) {
    case "day": return { from: anchor, to: anchor };
    case "week": return { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) };
    case "month": return span(month, 1);
    case "quarter": return span(`${anchor.slice(0, 4)}-${String(Math.floor((Number(anchor.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`, 3);
    case "3m": case "6m": case "12m": return { from: addDays(addMonths(today, -Number(preset.slice(0, -1))), 1), to: today };
    case "year": return span(`${anchor.slice(0, 4)}-01-01`, 12);
    case "all": return ALL_TIME;
    default: return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
  }
}
export const rangeText = (range: Range) => range === ALL_TIME ? "Toàn bộ lịch sử" : range.from === range.to ? fullDate(range.from) : `${fullDate(range.from)} – ${fullDate(range.to)}`;

export type ReportSources = {
  children: readonly Child[]; foods: readonly Food[]; health: readonly HealthEntry[]; dev: readonly DevEntry[]; meals: readonly MealEntry[];
  /** Absent when the report shows no money. */
  finance?: { doc: ExpenseDoc; scope: string; data: ChildFinanceData };
  images: Readonly<Record<string, string>>; today: string; generated: string;
};
export type ReportOptions = { type: ReportType; childId: string; range: Range; sections: readonly string[]; excludedMemories: readonly string[]; compact: boolean };

const columns = (...list: [string, Column["kind"]?][]): Column[] => list.map(([label, kind]) => ({ label, kind: kind ?? "text" }));
const orNone = (text: string) => text.trim() || "Chưa ghi nhận";
const inPeriod = (date: string, range: Range) => Boolean(date) && inRange(date, range);

type Context = ReportSources & ReportOptions & { blocks: Block[]; has: (key: string) => boolean; tag: (name: string, child?: Child) => string; kids: Child[] };

function table(c: Context, title: string, sheet: string, cols: Column[], rows: Cell[][], level: 1 | 2 = 2) {
  c.blocks.push({ type: "heading", level, text: title });
  c.blocks.push(rows.length ? { type: "table", sheet, columns: cols, rows } : { type: "note", text: "Không có dữ liệu trong kỳ này." });
}

const healthOf = <K extends HealthEntry["kind"]>(c: Context, child: Child, kind: K) =>
  byNewest(ofKind(c.health, kind).filter(e => e.childId === child.id));

function identity(c: Context, child: Child) {
  const rows: [string, string][] = [["Tên gọi", child.nickname], ["Họ và tên", orNone(child.fullName)],
    ["Ngày sinh", child.birthDate ? fullDate(child.birthDate) : "Chưa ghi nhận"], ["Giới tính", child.gender === "male" ? "Nam" : child.gender === "female" ? "Nữ" : "Chưa ghi nhận"]];
  if (child.birthDate) rows.push(["Tuổi thực", ageText(child.birthDate, c.today) || "Chưa ghi nhận"]);
  const corrected = correctedAge(child, c.today);
  if (corrected.kind === "corrected") rows.push(["Tuổi hiệu chỉnh", ageText(corrected.from, c.today)]);
  if (corrected.kind === "before-due") rows.push(["Tuổi hiệu chỉnh", `Chưa đến ngày dự sinh ${fullDate(corrected.dueDate)}`]);
  c.blocks.push({ type: "facts", sheet: c.tag("Thông tin bé", child), rows });
}

function birth(c: Context, child: Child) {
  const unit = (value: number | null | undefined, suffix: string) => value ? `${formatNumber(value)} ${suffix}` : "Chưa ghi nhận";
  c.blocks.push({ type: "heading", level: 2, text: "Thông tin lúc sinh" }, { type: "facts", sheet: c.tag("Lúc sinh", child), rows: [
    ["Tuổi thai", child.gestationWeeks ? `${child.gestationWeeks} tuần ${child.gestationDays ?? 0} ngày` : "Chưa ghi nhận"],
    ["Cân nặng lúc sinh", unit(child.birthWeightKg, "kg")], ["Chiều dài lúc sinh", unit(child.birthLengthCm, "cm")],
    ["Kiểu sinh", child.birthType === "single" ? "Sinh đơn" : child.birthType === "twin" ? "Sinh đôi" : child.birthType === "multiple" ? "Đa thai" : "Chưa ghi nhận"],
  ] });
}

function measurements(c: Context, child: Child) {
  // Oldest first, so each change is measured from the previous value inside the period.
  const list = healthOf(c, child, "growth").filter(e => inPeriod(dateOf(e.at), c.range)).reverse();
  const previous: Partial<Record<string, number>> = {};
  const rows = list.map(e => [dateOf(e.at), ...METRICS.flatMap(([key]) => {
    const value = e[key], before = previous[key];
    if (value !== null) previous[key] = value;
    return [value, value !== null && before !== undefined ? formatDelta(Math.round((value - before) * 100) / 100) : null];
  })]);
  table(c, "Số đo đã ghi nhận", c.tag("Tăng trưởng", child),
    columns(["Ngày đo", "date"], ["Cân nặng (kg)", "number"], ["±"], ["Chiều cao (cm)", "number"], ["±"], ["Vòng đầu (cm)", "number"], ["±"]), rows);
}

function charts(c: Context, child: Child) {
  const list = healthOf(c, child, "growth").filter(e => inPeriod(dateOf(e.at), c.range)).reverse();
  for (const [key, label, unit] of METRICS) {
    const points = list.filter(e => e[key] !== null).map(e => ({ x: instant(e.at), label: `${shortDate(dateOf(e.at))}/${dateOf(e.at).slice(2, 4)}`, value: e[key]! }));
    // One measurement is already in the table; a chart of it would show no trend.
    if (points.length > 1) c.blocks.push({ type: "chart", kind: "line", title: `${label} (${unit}) · ${child.nickname}`, unit, points });
  }
}

function symptoms(c: Context, child: Child) {
  table(c, "Triệu chứng đã ghi nhận", c.tag("Triệu chứng", child), columns(["Ngày", "date"], ["Triệu chứng"], ["Nhiệt độ (°C)", "number"], ["Diễn biến"], ["Ghi chú"]),
    healthOf(c, child, "log").filter(e => inPeriod(dateOf(e.at), c.range)).map(e => [dateOf(e.at), symptomText(e), e.temperature, conditionLabel(e.condition), e.note]));
}
function episodes(c: Context, child: Child) {
  table(c, "Đợt bệnh", c.tag("Đợt bệnh", child), columns(["Bắt đầu", "date"], ["Tên đợt"], ["Trạng thái"], ["Ghi chú"]),
    healthOf(c, child, "episode").filter(e => inPeriod(dateOf(e.at), c.range)).map(e => [dateOf(e.at), e.title, e.closed ? "Đã kết thúc" : "Đang theo dõi", e.note]));
}
function visits(c: Context, child: Child) {
  const all = healthOf(c, child, "visit");
  table(c, "Lần khám", c.tag("Khám bệnh", child), columns(["Ngày", "date"], ["Nơi khám"], ["Bác sĩ"], ["Lý do"], ["Kết luận"], ["Dặn dò"], ["Tái khám", "date"]),
    all.filter(e => inPeriod(dateOf(e.at), c.range)).map(e => [dateOf(e.at), e.place, e.doctor, e.reason, e.conclusion, [e.advice, e.note].filter(Boolean).join(". "), e.followUp]));
  const upcoming = all.filter(e => e.followUp >= c.today);
  if (upcoming.length) table(c, "Lịch tái khám sắp tới", c.tag("Tái khám", child), columns(["Ngày hẹn", "date"], ["Nơi khám"], ["Lý do"]),
    upcoming.sort((a, b) => a.followUp.localeCompare(b.followUp)).map(e => [e.followUp, e.place, e.reason]));
}
function medications(c: Context, child: Child) {
  table(c, "Đơn thuốc", c.tag("Đơn thuốc", child), columns(["Thuốc"], ["Cách dùng theo đơn"], ["Từ ngày", "date"], ["Đến ngày", "date"], ["Người kê"], ["Ghi chú"]),
    healthOf(c, child, "medication").filter(e => !e.startDate && !e.endDate ? inPeriod(dateOf(e.at), c.range) : (e.startDate || e.endDate) <= c.range.to && (e.endDate || "9999") >= c.range.from)
      .map(e => [e.name, e.instructions, e.startDate, e.endDate, e.prescriber, e.note]));
  table(c, "Các lần đã dùng thuốc", c.tag("Lần dùng thuốc", child), columns(["Ngày", "date"], ["Giờ"], ["Thuốc"], ["Lượng đã ghi"], ["Ghi chú"]),
    healthOf(c, child, "intake").filter(e => inPeriod(dateOf(e.at), c.range)).map(e => [dateOf(e.at), e.at.slice(11, 16), e.name, e.amount, e.note]));
}

/** A planned dose is never listed with the given ones. */
function vaccines(c: Context, child: Child, showDone: boolean, showPlanned: boolean, notes: boolean, compact: boolean) {
  const records = healthOf(c, child, "vaccine"), all = records.filter(e => !isConsult(e));
  const extra = (e: typeof all[number]): Cell[] => [...compact ? [] : [e.place], ...notes ? [e.note] : []];
  const extraColumns: [string][] = [...compact ? [] : [["Cơ sở tiêm"] as [string]], ...notes ? [["Ghi chú / phản ứng đã ghi"] as [string]] : []];
  if (showDone) table(c, "Mũi đã tiêm", c.tag("Đã tiêm", child), columns(["Vắc xin"], ["Mũi"], ["Ngày tiêm", "date"], ...compact ? [] : [["Ngày dự kiến", "date"] as [string, "date"]], ...extraColumns),
    all.filter(e => inPeriod(e.doneDate, c.range)).sort((a, b) => a.doneDate.localeCompare(b.doneDate))
      .map(e => [e.name, e.dose, e.doneDate, ...compact ? [] : [e.dueDate], ...extra(e)]));
  if (showPlanned) table(c, "Kế hoạch, chưa tiêm", c.tag("Chưa tiêm", child), columns(["Vắc xin"], ["Mũi"], ["Ngày dự kiến", "date"], ["Giờ"], ["Trạng thái"], ...extraColumns),
    all.filter(e => !e.doneDate && (inPeriod(e.dueDate, c.range) || e.dueDate >= c.today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map(e => [e.name, e.dose, e.dueDate, e.time, statusLabel(vaccineStatus(e, c.today)), ...extra(e)]));
  const consults = records.filter(e => isConsult(e) && (e.doneDate ? showDone && inPeriod(e.doneDate, c.range) : showPlanned && (inPeriod(e.dueDate, c.range) || e.dueDate >= c.today)))
    .sort((a, b) => (a.dueDate || a.doneDate).localeCompare(b.dueDate || b.doneDate));
  if (consults.length) table(c, "Lịch tư vấn, không tính là mũi tiêm", c.tag("Tư vấn", child), columns(["Nội dung"], ["Ngày hẹn", "date"], ["Ngày đã tư vấn", "date"], ["Trạng thái"], ...extraColumns),
    consults.map(e => [vaccineTitle(e), e.dueDate, e.doneDate, statusLabel(vaccineStatus(e, c.today), true), ...extra(e)]));
}

function milestones(c: Context, child: Child) {
  const list = milestonesOf(c.dev, [child.id]).filter(m => milestoneDate(m) ? inPeriod(milestoneDate(m), c.range) : c.range === ALL_TIME && m.status !== "not-yet")
    .sort((a, b) => milestoneDate(a).localeCompare(milestoneDate(b)));
  table(c, "Cột mốc đã ghi nhận", c.tag("Cột mốc", child), columns(["Tháng"], ["Cột mốc"], ["Lĩnh vực"], ["Quan sát lần đầu", "date"], ["Đạt được", "date"], ["Trạng thái"], ["Ghi chú"]),
    list.map(m => [milestoneDate(m) ? `${milestoneDate(m).slice(5, 7)}/${milestoneDate(m).slice(0, 4)}` : "", m.name, categoryLabel(m.category), m.observedDate, m.achievedDate, statusName(m.status), m.note]));
}
/** A shared memory appears once, naming everyone in it. */
function memories(c: Context) {
  const list = memoriesOf(c.dev, c.kids.map(k => k.id)).filter(m => inPeriod(m.date, c.range) && !c.excludedMemories.includes(m.id)).reverse();
  table(c, "Kỷ niệm", "Kỷ niệm", columns(["Ngày", "date"], ["Tiêu đề"], ["Loại"], ["Bé"], ["Mô tả"]),
    list.map(m => [m.date, m.title, m.category, c.kids.filter(k => m.childIds.includes(k.id)).map(k => k.nickname).join(", "), m.description]), 1);
  if (!c.has("photos")) return;
  const items = list.flatMap(m => m.photoIds.filter(id => c.images[id]).map(id => ({ src: c.images[id], caption: `${fullDate(m.date)} · ${m.title}` })));
  if (items.length) c.blocks.push({ type: "images", items });
}

/* ---------- money ---------- */
function months(rows: readonly ExpenseRow[], range: Range): string[] {
  const dates = rows.filter(r => r.status === "ok" && inRange(r.tx!.date, range)).map(r => r.tx!.date.slice(0, 7)).sort();
  const from = range === ALL_TIME ? dates[0] : range.from.slice(0, 7), to = range === ALL_TIME ? dates.at(-1) : range.to.slice(0, 7);
  const list: string[] = [];
  for (let m = from; m && to && m <= to && list.length < 600; m = addMonths(`${m}-01`, 1).slice(0, 7)) list.push(m);
  return list;
}
const clip = (month: string, range: Range): Range => {
  const from = `${month}-01`, to = addDays(addMonths(from, 1), -1);
  return { from: from > range.from ? from : range.from, to: to < range.to ? to : range.to };
};

function money(c: Context, show: { totals: boolean; groups: boolean; trend: boolean; transactions: boolean; budgets: boolean; funds: boolean }) {
  if (!c.finance) return;
  const { doc, scope, data } = c.finance;
  const childId = c.childId;
  const rows = expenseRows(doc, scope, data.transactions, data.categories);
  const summary = summarize(rows, c.range, childId);
  const root = childCategory(doc, scope, data.categories);
  const kidName = (id: string) => c.children.find(k => k.id === id)?.nickname ?? "Hồ sơ đã xóa";
  if (c.type !== "expense") c.blocks.push({ type: "heading", level: 1, text: "Chi phí chăm sóc con" });
  if (root) c.blocks.push({ type: "note", text: `Lấy từ giao dịch thuộc danh mục ${root.name}.` });
  const unresolved = rows.filter(r => r.status !== "ok" && (r.tx ? inRange(r.tx.date, c.range) : c.range === ALL_TIME)).length;
  if (unresolved) c.blocks.push({ type: "note", text: `${unresolved} giao dịch cần đối soát không được tính vào số liệu.` });
  if (show.totals) table(c, "Tổng và phân bổ", "Tổng chi phí", columns(["Khoản"], ["Số tiền", "money"]), [
    ["Tổng chi thực tế", summary.total], ...summary.refunded ? [["Đã hoàn", summary.refunded], ["Chi ròng", summary.net]] as Cell[][] : [],
    ...c.kids.map(k => [`Phân bổ cho ${k.nickname}`, summary.perChild[k.id] ?? 0]),
    // Allocations to profiles not listed above, so the parts still add up to the total.
    ...Object.entries(summary.perChild).filter(([id]) => !c.kids.some(k => k.id === id)).map(([id, amount]) => [`Phân bổ cho ${kidName(id)}`, amount]),
    ...childId ? [] : [["Chi phí chung", summary.shared]],
  ]);
  if (show.groups) table(c, "Theo nhóm chi", "Nhóm chi", columns(["Nhóm"], ["Số tiền", "money"]),
    Object.entries(summary.perGroup).sort((a, b) => b[1] - a[1]).map(([key, amount]) => [groupLabel(key), amount]));
  const list = months(rows, c.range);
  if (show.trend) {
    const trend = list.map(m => ({ m, total: summarize(rows, clip(m, c.range), childId).total }));
    table(c, "Theo tháng", "Theo tháng", columns(["Tháng"], ["Số tiền", "money"]), trend.map(t => [`${t.m.slice(5)}/${t.m.slice(0, 4)}`, t.total]));
    if (trend.length > 1 && summary.total) c.blocks.push({ type: "chart", kind: "bar", title: "Chi phí theo tháng", unit: "đ",
      points: trend.slice(-24).map((t, i) => ({ x: i, label: `T${Number(t.m.slice(5))}/${t.m.slice(2, 4)}`, value: t.total })) });
  }
  if (show.transactions) table(c, "Giao dịch", "Giao dịch",
    columns(["Ngày", "date"], ["Mô tả"], ["Danh mục"], ["Ví"], ["Phân bổ"], ["Số tiền tính", "money"], ["Hoàn", "money"]),
    countedRows(rows, c.range, childId).sort((a, b) => a.tx.date.localeCompare(b.tx.date)).map(r => [
      r.tx.date.slice(0, 10), r.tx.note, data.categories.find(x => x.id === r.tx.categoryId)?.name ?? "", data.wallets.find(x => x.id === r.tx.walletId)?.name ?? "",
      [...r.shares.map(x => kidName(x.childId)), ...r.shared > 0 ? ["Chung"] : []].join(", "), amountFor(r, childId), refundFor(r, childId) || null]));
  if (show.budgets) {
    table(c, "Ngân sách", "Ngân sách", columns(["Danh mục"], ["Hạn mức", "money"], ["Đã chi", "money"], ["Còn lại", "money"], ["Sử dụng (%)", "number"]),
      childBudgets(doc, scope, data, rows, list).map(b => [b.name, b.limit, b.spent, b.remaining, b.percent]));
    c.blocks.push({ type: "note", text: "Ngân sách tính trọn tháng cho cả danh mục, theo trang Ngân sách." });
  }
  if (show.funds) {
    table(c, "Mục tiêu và tiết kiệm", "Mục tiêu", columns(["Tên"], ["Dành cho"], ["Hiện có", "money"], ["Mục tiêu", "money"]),
      doc.funds.filter(f => f.scope === scope && (!childId || !f.childId || f.childId === childId)).flatMap(f => {
        const view = fundView(f, data);
        return view ? [[view.name, f.childId ? kidName(f.childId) : "Chung", view.current, view.target || null]] : [];
      }));
    c.blocks.push({ type: "note", text: `Số dư quỹ là số tại ngày lập báo cáo (${fullDate(c.today)}), không phải cuối kỳ.` });
  }
}

/** Costs noted on vaccinations not yet given: expected, never part of the actual totals. */
function plannedCosts(c: Context) {
  const rows = ofKind(c.health, "vaccine").filter(v => !v.doneDate && v.cost && c.kids.some(k => k.id === v.childId) && (inPeriod(v.dueDate, c.range) || v.dueDate >= c.today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map(v => [v.dueDate, c.kids.find(k => k.id === v.childId)!.nickname, vaccineTitle(v), v.cost!]);
  table(c, "Chi phí y tế dự kiến, chưa phát sinh", "Chi phí dự kiến", columns(["Ngày dự kiến", "date"], ["Bé"], ["Nội dung"], ["Số tiền dự kiến", "money"]), rows);
}

/* ---------- meals ---------- */
function meals(c: Context) {
  const list = c.meals.filter(m => inPeriod(m.date, c.range) && (!c.childId || m.childIds.includes(c.childId)))
    .sort((a, b) => a.date.localeCompare(b.date) || slotOrder(a.slot) - slotOrder(b.slot));
  const names = (entry: MealEntry) => c.childId ? "" : c.children.filter(k => entry.childIds.includes(k.id)).map(k => k.nickname).join(", ");
  const food = (entry: MealEntry) => c.foods.find(f => f.id === entry.foodId);
  const warning = (entry: MealEntry) => {
    const dish = food(entry);
    if (!c.has("allergies") || !dish) return "";
    return allergyMatches(dish, c.kids.filter(k => entry.childIds.includes(k.id))).map(x => `${x.child.nickname}: ${x.terms.join(", ")}`).join("; ");
  };
  const dates: string[] = [];
  for (let day = c.range.from; day <= c.range.to && dates.length < 62; day = addDays(day, 1)) dates.push(day);
  if (c.has("plan")) {
    if (dates.length === 7 && list.length) {
      const slots = [...new Map(list.map(m => [slotLabel(m), slotOrder(m.slot)])).entries()].sort((a, b) => a[1] - b[1]);
      table(c, "Thực đơn tuần", "Thực đơn tuần", columns(["Bữa"], ...dates.map((d, i) => [`${WEEKDAY_SHORT[i]} ${shortDate(d)}`] as [string])),
        slots.map(([slot]) => [slot, ...dates.map(day => list.filter(m => m.date === day && slotLabel(m) === slot)
          .map(m => [m.foodName, names(m) && `(${names(m)})`, warning(m) && `[Dị ứng: ${warning(m)}]`].filter(Boolean).join(" ")).join("; "))]), 1);
    } else table(c, "Thực đơn", "Thực đơn", columns(["Ngày", "date"], ["Bữa"], ["Món"], ["Bé"], ["Cảnh báo dị ứng"]),
      list.map(m => [m.date, slotLabel(m), m.foodName, names(m) || c.kids[0]?.nickname || "", warning(m)]), 1);
  }
  if (c.has("details")) {
    const used = [...new Set(list.map(m => m.foodId))].map(id => {
      const entries = list.filter(m => m.foodId === id), dish = food(entries[0]);
      const notes = [...new Set(entries.flatMap(m => [m.note, ...Object.values(m.childNotes)]).filter(Boolean))];
      return [entries[0].foodName, dish?.ingredients.join(", ") ?? "", [dish?.note, ...notes].filter(Boolean).join("; ")];
    });
    table(c, "Nguyên liệu và ghi chú", "Nguyên liệu", columns(["Món"], ["Nguyên liệu"], ["Ghi chú"]), used);
  }
  if (c.has("allergies")) c.blocks.push({ type: "note", text: "Cảnh báo dị ứng chỉ so từ khóa đã nhập; không có cảnh báo không có nghĩa là món an toàn." });
}

/* ---------- assembly ---------- */
function perChild(c: Context, each: (child: Child) => void) {
  c.kids.forEach((child, i) => {
    c.blocks.push({ type: "heading", level: 1, text: child.nickname, newPage: i > 0 });
    each(child);
  });
}

function growthChange(c: Context, child: Child) {
  const list = healthOf(c, child, "growth").filter(e => inPeriod(dateOf(e.at), c.range)).reverse();
  table(c, "Thay đổi tăng trưởng trong năm", c.tag("Tăng trưởng", child), columns(["Chỉ số"], ["Đầu kỳ", "number"], ["Ngày", "date"], ["Cuối kỳ", "number"], ["Ngày", "date"], ["Thay đổi"]),
    METRICS.flatMap(([key, label, unit]) => {
      const values = list.filter(e => e[key] !== null);
      if (!values.length) return [];
      const first = values[0], last = values.at(-1)!;
      // One measurement shows no change; nothing is filled in for it.
      return [[`${label} (${unit})`, first[key], dateOf(first.at), values.length > 1 ? last[key] : null, values.length > 1 ? dateOf(last.at) : null,
        values.length > 1 ? formatDelta(Math.round((last[key]! - first[key]!) * 100) / 100) : null] as Cell[]];
    }));
}

export function buildReport(sources: ReportSources, options: ReportOptions): ReportDoc {
  const kids = sources.children.filter(k => options.childId ? k.id === options.childId : !k.archived);
  const has = (key: string) => options.sections.includes(key);
  const c: Context = { ...sources, ...options, kids, has, blocks: [], tag: (name, child) => child && kids.length > 1 ? `${name} - ${child.nickname}` : name };
  const { type } = options;

  if (type === "profile") perChild(c, child => {
    if (has("identity")) identity(c, child);
    if (has("birth")) birth(c, child);
    const facts: [string, string][] = [];
    if (has("allergies")) facts.push(["Dị ứng", orNone(child.allergies.join(", "))]);
    if (has("history")) facts.push(["Tiền sử bệnh", orNone(child.history ?? "")]);
    if (facts.length) c.blocks.push({ type: "heading", level: 2, text: "Lưu ý sức khỏe" }, { type: "facts", sheet: c.tag("Lưu ý", child), rows: facts });
    if (has("growth")) {
      const list = healthOf(c, child, "growth").filter(e => inPeriod(dateOf(e.at), c.range));
      table(c, "Số đo mới nhất", c.tag("Số đo", child), columns(["Chỉ số"], ["Giá trị", "number"], ["Ngày đo", "date"]),
        METRICS.flatMap(([key, label, unit]) => { const found = list.find(e => e[key] !== null); return found ? [[`${label} (${unit})`, found[key], dateOf(found.at)]] : []; }));
    }
    if (has("visits")) visits(c, child);
    if (has("medications")) medications(c, child);
    if (has("vaccines")) vaccines(c, child, true, true, true, false);
    if (has("milestones")) milestones(c, child);
  });
  if (type === "health") perChild(c, child => {
    identity(c, child);
    if (has("measurements")) measurements(c, child);
    if (has("charts")) charts(c, child);
    if (has("symptoms")) symptoms(c, child);
    if (has("episodes")) episodes(c, child);
    if (has("visits")) visits(c, child);
    if (has("medications")) medications(c, child);
  });
  if (type === "vaccine") perChild(c, child => {
    identity(c, child);
    vaccines(c, child, has("done"), has("planned"), has("notes"), options.compact);
    c.blocks.push({ type: "note", text: "Ghi theo dữ liệu phụ huynh đã nhập. Ứng dụng chưa lưu số lô vắc xin." });
  });
  if (type === "development") {
    // A memories-only summary needs no page of its own for each child.
    if (has("milestones")) perChild(c, child => { identity(c, child); milestones(c, child); });
    if (has("memories")) memories(c);
  }
  if (type === "expense") {
    money(c, { totals: has("totals"), groups: has("groups"), trend: has("trend"), transactions: has("transactions"), budgets: has("budgets"), funds: has("funds") });
    if (has("planned")) plannedCosts(c);
  }
  if (type === "meals") meals(c);
  if (type === "annual") {
    perChild(c, child => {
      identity(c, child);
      if (has("growth")) growthChange(c, child);
      if (has("vaccines")) vaccines(c, child, true, false, false, false);
      if (has("visits")) visits(c, child);
      if (has("milestones")) milestones(c, child);
    });
    if (has("memories")) memories(c);
    if (has("expenses") || has("budgets") || has("funds")) {
      money(c, { totals: has("expenses"), groups: has("expenses"), trend: has("expenses"), transactions: false, budgets: has("budgets"), funds: has("funds") });
    }
  }

  const title = REPORT_TYPES.find(([key]) => key === type)![1];
  const who = options.childId ? kids[0]?.nickname ?? "" : kids.map(k => k.nickname).join(" và ");
  const slug = title.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return {
    title, subtitle: [who, `Kỳ: ${rangeText(options.range)}`].filter(Boolean).join(" · "), generated: sources.generated,
    filename: `${slug}_${sources.today}`,
    landscape: c.blocks.some(b => b.type === "table" && b.columns.length > 7),
    blocks: c.blocks,
  };
}
