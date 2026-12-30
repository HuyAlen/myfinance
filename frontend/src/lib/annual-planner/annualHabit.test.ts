import { describe, expect, it } from "vitest";
import { canCheckHabit, clampHabitDate, habitCycle, habitOverview, habitStreak, habitViewRange, navigateHabitDate, toggleHabitDate } from "./annualHabit";
import { canImportOverview, defaultAnnualPlan, deleteSheet, validateAnnualPlan, type PlannerHabit } from "./annualPlanner";

const base = (patch: Partial<PlannerHabit> = {}): PlannerHabit => ({
  id: "h", sheetId: "family", title: "Đọc sách", frequency: "daily", target: 1,
  startDate: "2027-01-01", endDate: "", doneDates: [], ...patch,
});
describe("habit document compatibility", () => {
  it("validates old plans and optional P2 habits; import cannot overwrite a habit", () => {
    const plan = defaultAnnualPlan();
    expect(validateAnnualPlan(plan, 2027)).toEqual(plan);
    const withHabit = { ...plan, habits: [base()] };
    expect(validateAnnualPlan(withHabit, 2027)).toEqual(withHabit);
    expect(canImportOverview(withHabit)).toBe(false);
    expect(canImportOverview({ ...plan, habits: [] })).toBe(true);
  });
  it.each([
    { target: 2 }, { frequency: "weekly", target: 8 }, { frequency: "monthly", target: 32 }, { target: 0 },
    { sheetId: "missing" }, { title: "" }, { startDate: "2026-12-31" }, { startDate: "2027-02-29" },
    { endDate: "2026-12-31" }, { doneDates: ["2027-02-30"] }, { doneDates: ["2028-01-01"] },
    { doneDates: ["2027-01-01", "2027-01-01"] }, { startDate: "2027-02-01", doneDates: ["2027-01-01"] },
    { endDate: "2027-01-05", doneDates: ["2027-01-06"] },
  ])("rejects invalid habit %j", patch => {
    expect(() => validateAnnualPlan({ ...defaultAnnualPlan(), habits: [base(patch as Partial<PlannerHabit>)] }, 2027)).toThrow();
  });
  it("rejects duplicate habit IDs, enforces cap and removes linked habits with deleted sheet only", () => {
    const plan = { ...defaultAnnualPlan(), habits: [base(), base({id:"other", sheetId:"health"})] };
    expect(() => validateAnnualPlan({ ...plan, habits: [base(), base()] }, 2027)).toThrow();
    expect(() => validateAnnualPlan({ ...plan, habits: Array.from({length:31}, (_,i)=>base({id:String(i)})) }, 2027)).toThrow();
    expect(deleteSheet(plan, "family").habits).toEqual([plan.habits[1]]);
    expect(plan.habits).toHaveLength(2);
  });
});
describe("habit date ranges and tracking", () => {
  it("uses Monday weeks, clamps year edges and handles leap-month navigation", () => {
    expect(habitViewRange(2027,"2027-01-01","week")).toEqual({start:"2027-01-01",end:"2027-01-03",dates:["2027-01-01","2027-01-02","2027-01-03"]});
    expect(habitViewRange(2027,"2027-06-15","week").dates).toHaveLength(7);
    expect(habitViewRange(2028,"2028-02-01","month").dates).toHaveLength(29);
    expect(navigateHabitDate(2027,"2027-01-31","month",1)).toBe("2027-02-28");
    expect(navigateHabitDate(2027,"2027-12-31","week",1)).toBe("2027-12-31");
    expect(clampHabitDate(2027,"2026-12-30")).toBe("2027-01-01");
  });
  it("allows distinct actual dates, undo, no changes in future/outside lifetime or year", () => {
    const habit=base({startDate:"2027-01-03",endDate:"2027-01-06"});
    const now="2027-01-05";
    for (const d of ["2027-01-02","2027-01-06","2027-01-07","2026-12-31","2027-02-30",""]) {
      expect(canCheckHabit(habit,2027,d,now)).toBe(false);
      expect(toggleHabitDate(habit,2027,d,now)).toBe(habit);
    }
    const a=toggleHabitDate(habit,2027,"2027-01-05",now);
    const b=toggleHabitDate(a,2027,"2027-01-03",now);
    expect(b.doneDates).toEqual(["2027-01-03","2027-01-05"]);
    expect(toggleHabitDate(b,2027,"2027-01-05",now).doneDates).toEqual(["2027-01-03"]);
    expect(habit.doneDates).toEqual([]);
  });
  it("calculates daily, weekly distinct dates, monthly goals and no future credit", () => {
    expect(habitCycle(base(),2027,"2027-06-15","2027-06-14").state).toBe("upcoming");
    expect(habitCycle(base(),2027,"2027-06-15","2027-06-15").state).toBe("open");
    expect(habitCycle(base(),2027,"2027-06-15","2027-06-16").state).toBe("missed");
    const weekly=base({frequency:"weekly",target:3,doneDates:["2027-06-14","2027-06-15","2027-06-17","2027-06-07"]});
    expect(habitCycle(weekly,2027,"2027-06-15","2027-06-15")).toMatchObject({target:3,done:2,percent:66,state:"open"});
    expect(habitCycle(weekly,2027,"2027-06-15","2027-06-17")).toMatchObject({target:3,done:3,percent:100,state:"achieved"});
    const monthly=base({frequency:"monthly",target:3,doneDates:["2027-06-01","2027-06-02","2027-06-03","2027-06-04"]});
    expect(habitCycle(monthly,2027,"2027-06-01","2027-06-30")).toMatchObject({target:3,done:4,percent:100,state:"achieved"});
  });
  it("caps goals for clipped cycles, short months and inactive date ranges", () => {
    expect(habitCycle(base({frequency:"weekly",target:7}),2027,"2027-01-01","2027-01-01").target).toBe(3);
    expect(habitCycle(base({frequency:"monthly",target:31}),2027,"2027-02-01","2027-02-01").target).toBe(28);
    const short=base({frequency:"weekly",target:5,startDate:"2027-06-18",endDate:"2027-06-19"});
    expect(habitCycle(short,2027,"2027-06-15","2027-06-15")).toMatchObject({target:2,state:"upcoming"});
    expect(habitCycle(short,2027,"2027-06-22","2027-06-22").state).toBe("inactive");
  });
  it("streak preserves an unfinished current cycle, resets after missed closed one, and stops at plan year", () => {
    const daily=base({doneDates:["2027-01-01","2027-01-02","2027-01-03"]});
    expect(habitStreak(daily,2027,"2027-01-04")).toBe(3);
    expect(habitStreak(daily,2027,"2027-01-05")).toBe(0);
    const weekly=base({frequency:"weekly",target:1,doneDates:["2027-01-01","2027-01-04"]});
    expect(habitStreak(weekly,2027,"2027-01-11")).toBe(2);
    expect(habitStreak(weekly,2027,"2027-01-18")).toBe(0);
    expect(habitStreak(base({startDate:"2027-06-01"}),2027,"2027-05-31")).toBe(0);
  });
  it("overview does not combine habits with task progress or pretend another plan year is today", () => {
    const plan={...defaultAnnualPlan(),habits:[base({doneDates:["2027-06-15"]}),base({id:"future",startDate:"2027-07-01"})]};
    expect(habitOverview(plan,2027,"2027-06-15")).toEqual({total:2,active:1,checkIns:1,achieved:1,current:true});
    expect(habitOverview(plan,2027,"2026-12-30")).toEqual({total:2,active:0,checkIns:0,achieved:0,current:false});
  });
});
