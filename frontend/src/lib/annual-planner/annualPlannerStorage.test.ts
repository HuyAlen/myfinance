import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { defaultAnnualPlan, setCalendarNote, type AnnualPlan } from "./annualPlanner";

const query = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), insert: vi.fn(), update: vi.fn(),
  maybeSingle: vi.fn(), getSession: vi.fn(),
}));
vi.mock("@/src/lib/supabase", () => ({ supabase: { from: query.from, auth: { getSession: query.getSession } } }));
import { loadAnnualPlan, saveAnnualPlan } from "./annualPlannerStorage";

beforeEach(() => {
  vi.resetAllMocks();
  for (const fn of [query.from, query.select, query.eq, query.insert, query.update]) fn.mockReturnValue(query);
  query.getSession.mockResolvedValue({ data: { session: { user: { id: "alice" } } }, error: null });
});
describe("annual planner storage", () => {
  it("loads only the logged-in account and year, returns an unsaved template when missing", async () => {
    query.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await loadAnnualPlan("alice", 2027)).revision).toBeNull();
    expect(query.eq.mock.calls).toEqual([["user_id", "alice"], ["year", 2027]]);
    await expect(loadAnnualPlan("bob", 2027)).rejects.toThrow("Phiên đăng nhập");
  });
  it("fails closed on read error and on invalid stored data", async () => {
    query.maybeSingle.mockResolvedValueOnce({ data: null, error: { code: "42P01" } });
    await expect(loadAnnualPlan("alice", 2027)).rejects.toThrow("Không tải");
    query.maybeSingle.mockResolvedValueOnce({ data: { revision: 1, document: {} }, error: null });
    await expect(loadAnnualPlan("alice", 2027)).rejects.toThrow();
  });
  it("inserts first save and uses compare-and-swap for existing versions", async () => {
    const document = defaultAnnualPlan();
    query.maybeSingle.mockResolvedValueOnce({ data: { revision: 1, document }, error: null });
    await saveAnnualPlan("alice", 2027, document, null);
    expect(query.insert).toHaveBeenCalledWith({ user_id: "alice", year: 2027, document, revision: 1 });
    query.maybeSingle.mockResolvedValueOnce({ data: { revision: 2, document }, error: null });
    await saveAnnualPlan("alice", 2027, document, 1);
    expect(query.update).toHaveBeenCalledWith({ document, revision: 2 });
    expect(query.eq.mock.calls.slice(-3)).toEqual([["user_id", "alice"], ["year", 2027], ["revision", 1]]);
  });
  it("round-trips habit history through the same owner/year/revision boundary", async () => {
    const document: AnnualPlan = { ...defaultAnnualPlan(), habits: [{
      id: "reading", sheetId: "family", title: "Đọc sách", frequency: "weekly",
      target: 3, startDate: "2027-01-01", endDate: "", doneDates: ["2027-01-02", "2027-01-03"],
    }] };
    query.maybeSingle.mockResolvedValue({ data: { revision: 4, document }, error: null });
    expect(await loadAnnualPlan("alice", 2027)).toEqual({ revision: 4, document });
    query.maybeSingle.mockResolvedValue({ data: { revision: 5, document }, error: null });
    expect((await saveAnnualPlan("alice", 2027, document, 4)).document.habits).toEqual(document.habits);
    expect(query.eq.mock.calls.slice(-3)).toEqual([["user_id", "alice"], ["year", 2027], ["revision", 4]]);
    await expect(saveAnnualPlan("bob", 2027, document, 4)).rejects.toThrow("Phiên đăng nhập");
    query.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(saveAnnualPlan("alice", 2027, document, 4)).rejects.toThrow("thiết bị khác");
  });
  it("round-trips calendar notes through the existing private year and revision boundary", async () => {
    const document = setCalendarNote(defaultAnnualPlan(), 2027, "2027-01-01", "Ghi chú");
    query.maybeSingle.mockResolvedValue({ data: { revision: 1, document }, error: null });
    expect((await saveAnnualPlan("alice", 2027, document, null)).document.calendarNotes).toEqual(document.calendarNotes);
    expect((await loadAnnualPlan("alice", 2027)).document.calendarNotes).toEqual(document.calendarNotes);
    await expect(saveAnnualPlan("bob", 2027, document, 1)).rejects.toThrow("Phiên đăng nhập");
    await expect(saveAnnualPlan("alice", 2028, document, 1)).rejects.toThrow("Ghi chú lịch");
    query.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(saveAnnualPlan("alice", 2027, document, 1)).rejects.toThrow("thiết bị khác");
    expect(query.eq.mock.calls.slice(-3)).toEqual([["user_id", "alice"], ["year", 2027], ["revision", 1]]);
  });
  it("does not overwrite a concurrent update or reinsert a conflicting plan", async () => {
    query.maybeSingle.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: null, error: { code: "23505" } });
    await expect(saveAnnualPlan("alice", 2027, defaultAnnualPlan(), 1)).rejects.toThrow("thiết bị khác");
    await expect(saveAnnualPlan("alice", 2027, defaultAnnualPlan(), null)).rejects.toThrow("thiết bị khác");
  });
  it("enforces account RLS and isolates the table from household ledger access", () => {
    const sql = readFileSync("supabase/annual-planner-p0.sql", "utf8");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("PRIMARY KEY (user_id, year)");
    expect(sql.match(/user_id = \(SELECT auth.uid\(\)\)/g)).toHaveLength(4);
    expect(sql).toContain("REVOKE ALL ON TABLE public.annual_plans FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("GRANT UPDATE (document, revision)");
    expect(sql).not.toContain("current_finance_scope_owner_user_id");
  });
});
