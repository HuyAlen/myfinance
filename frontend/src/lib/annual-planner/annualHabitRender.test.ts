import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AnnualHabitTracker, { HabitEntry, HabitOverviewPanel } from "@/src/components/annual-planner/AnnualHabitTracker";
import { habitCycle, habitViewRange } from "./annualHabit";
import { defaultAnnualPlan, type AnnualPlan, type PlannerHabit } from "./annualPlanner";

const habit: PlannerHabit = {
  id: "read", sheetId: "family", title: "Đọc sách", frequency: "daily", target: 1,
  startDate: "2027-01-01", endDate: "", doneDates: ["2027-06-15"],
};
const plan: AnnualPlan = { ...defaultAnnualPlan(), habits: [habit] };
const props = {
  plan, year: 2027, today: "2027-06-15", saving: false, initialSheet: "",
  onCreate: vi.fn(), onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(),
};
describe("habit tracker rendered markup", () => {
  it("renders day/week/month controls, current date, saved progress and undo control", () => {
    const html = renderToStaticMarkup(createElement(AnnualHabitTracker, props));
    expect(html).toContain('data-habit-view="day"');
    expect(html).toContain('data-habit-card="read"');
    expect(html).toContain('aria-pressed="true" aria-label="Bỏ check-in Đọc sách ngày');
    expect(html).toContain('data-habit-cycle-progress="true">1/1');
    expect(html).toContain(">Tuần</button>");
    expect(html).toContain(">Tháng</button>");
    expect(html).toContain("Đã check-in");
    expect(html).toContain("border-emerald-200 bg-emerald-50/30");
    expect(html).toContain('data-habit-row-layout="true"');
    expect(html).toContain('data-habit-identity="true"');
    expect(html).toContain('data-habit-progress-column="true"');
    expect(html).toContain('data-habit-actions="true"');
    expect(html).toContain('aria-label="Sửa thói quen Đọc sách"');
    expect(html).toContain('aria-label="Xóa thói quen Đọc sách"');
  });
  it("renders future year as non-checkable even when a habit is scheduled", () => {
    const html = renderToStaticMarkup(createElement(AnnualHabitTracker, { ...props, today: "2026-12-30" }));
    expect(html).toContain("Ngày đang xem ở tương lai");
    expect(html).toMatch(/data-habit-date="2027-01-01"[^>]*disabled=""/);
    expect(html).toContain("Chưa đến ngày");
    expect(html).toContain("cursor-not-allowed");
    expect(html).toContain("border-slate-200 bg-slate-100 text-slate-500");
  });
  it("renders the scoped goal empty state, while overview independently reports habits", () => {
    const html = renderToStaticMarkup(createElement(AnnualHabitTracker, { ...props, initialSheet: "health" }));
    expect(html).toContain("Mục tiêu này chưa có thói quen");
    expect(html).not.toContain('data-habit-card="read"');
    const overview = renderToStaticMarkup(createElement(HabitOverviewPanel, { plan, year: 2027, today: props.today, onOpen: vi.fn() }));
    expect(overview).toContain("1 check-in hôm nay");
    expect(overview).toContain("1/1 đạt chu kỳ");
  });
  it("renders all 27 habits in goal order with compact day rows, group counts and no pagination", () => {
    const base=defaultAnnualPlan();
    const sheets=[base.sheets[1],base.sheets[0],...base.sheets.slice(2)];
    const habits=Array.from({length:27},(_,i):PlannerHabit=>({
      ...habit,id:`habit-${i}`,title:`Thói quen ${i}`,sheetId:base.sheets[i%base.sheets.length].id,
      doneDates:i===1?["2027-06-15"]:[],
    }));
    const html=renderToStaticMarkup(createElement(AnnualHabitTracker,{...props,plan:{...base,sheets,habits}}));
    expect(html.match(/data-habit-card="/g)).toHaveLength(27);
    expect(html.match(/data-habit-row="day"/g)).toHaveLength(27);
    expect(html.indexOf('data-habit-group="health"')).toBeLessThan(html.indexOf('data-habit-group="family"'));
    expect(html.match(/data-habit-group="/g)).toHaveLength(6);
    expect(html).toContain('data-habit-layout="full-width"');
    expect(html.match(/data-habit-group-layout="checklist"/g)).toHaveLength(6);
    expect(html).toContain('grid min-w-0 grid-cols-1 gap-2 p-2 @min-[1080px]:grid-cols-2');
    expect(html.match(/data-habit-wide-last="true"/g)).toHaveLength(3);
    expect(html).toContain('@min-[1080px]:col-span-2');
    expect(html).toContain("border-l-emerald-500!");
    expect(html).toContain("bg-emerald-50 text-emerald-800");
    expect(html).toContain("border-l-pink-500!");
    expect(html).toContain("5 thói quen");
    expect(html).toContain('aria-label="Thu gọn nhóm Sức khỏe"');
    expect(html).toContain('aria-controls="habit-group-health"');
    expect(html).toContain("1/5 check-in");
    expect(html).toContain('aria-label="Lọc tần suất thói quen"');
    expect(html).not.toContain("Xem thêm");
    const scoped=renderToStaticMarkup(createElement(AnnualHabitTracker,{...props,plan:{...base,sheets,habits},initialSheet:"health"}));
    expect(scoped.match(/data-habit-card="/g)).toHaveLength(5);
    expect(scoped).not.toContain('data-habit-group="family"');
  });
  it("keeps future weekly goal clipping visible without enabling check-in", () => {
    const weekly: PlannerHabit = { ...habit, title: "Kiểm tra Watchlist", frequency: "weekly", target: 5, doneDates: [] };
    const anchor = "2027-01-01";
    const today = "2026-12-30";
    const html = renderToStaticMarkup(createElement(HabitEntry, {
      habit: weekly, year: 2027, anchor, today, view: "day", dates: [anchor], saving: false,
      progress: habitCycle(weekly, 2027, anchor, today), onToggle: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(),
    }));
    expect(html).toContain("5 lần/tuần");
    expect(html).toContain("Tuần 01/01–03/01");
    expect(html).toContain('data-habit-cycle-progress="true">0/3');
    expect(html).toContain("Kỳ này: 3 ngày");
    expect(html).toContain("Mục tiêu 5 lần, kỳ này có 3 ngày theo dõi.");
    expect(html).toMatch(/data-habit-date="2027-01-01"[^>]*disabled=""/);
  });
  it("shows every week/month date and blocks future cells, preserving cadence-specific progress", () => {
    const weekly:PlannerHabit={...habit,frequency:"weekly",target:3,doneDates:["2027-06-14","2027-06-15"]};
    const common={habit:weekly,year:2027,anchor:"2027-06-15",today:"2027-06-15",saving:false,
      progress:habitCycle(weekly,2027,"2027-06-15","2027-06-15"),onToggle:vi.fn(),onEdit:vi.fn(),onDelete:vi.fn()};
    const week=renderToStaticMarkup(createElement(HabitEntry,{...common,view:"week",dates:habitViewRange(2027,common.anchor,"week").dates}));
    expect(week.match(/data-habit-date="/g)).toHaveLength(7);
    expect(week).toContain('data-habit-cycle-progress="true">2/3');
    expect(week).toMatch(/data-habit-date="2027-06-15" aria-pressed="true"/);
    expect(week).toMatch(/data-habit-date="2027-06-16"[^>]*disabled=""/);
    const month=renderToStaticMarkup(createElement(HabitEntry,{...common,view:"month",dates:habitViewRange(2027,common.anchor,"month").dates}));
    expect(month.match(/data-habit-date="/g)).toHaveLength(30);
    expect(month).toContain('data-habit-cycle-progress="true">2/3');
    expect(month).toMatch(/data-habit-date="2027-06-30"[^>]*disabled=""/);
  });
});
