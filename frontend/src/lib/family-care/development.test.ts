import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { formatLocalISODate } from "@/src/lib/date/calendarDate";
import type { Child } from "./familyCare";
import { ageText } from "./healthLog";
import {
  correctedAge, developmentProblem, memoriesOf, orphanedPhotos, recentAchieved, removeDevelopment, timeline, upsertDevelopment,
  validateDevelopment, type DevEntry, type Memory, type Milestone,
} from "./development";
import { AGE_GROUPS, MILESTONE_TEMPLATES } from "./milestoneTemplates";
import { photoProblem, PHOTO_INPUT_LIMIT } from "./photo";

beforeAll(() => { process.env.TZ = "Asia/Ho_Chi_Minh"; });
const today = "2027-01-06";
const stone = (id: string, extra: Partial<Milestone> = {}): Milestone =>
  ({ id, kind: "milestone", childId: "matcha", name: "Tự ngồi " + id, category: "gross", status: "achieved", observedDate: "2026-11-01", achievedDate: "2026-12-01", note: "", photoIds: [], ...extra });
const memory = (id: string, extra: Partial<Memory> = {}): Memory =>
  ({ id, kind: "memory", childIds: ["matcha"], title: "Sinh nhật", date: "2026-12-20", category: "Sinh nhật", description: "", photoIds: [], milestoneId: "", ...extra });
const child = (extra: Partial<Child> = {}) => ({ id: "matcha", nickname: "Matcha", birthDate: "2026-07-01", ...extra }) as Child;
const valid = (...entries: unknown[]) => () => validateDevelopment({ version: 1, entries });

describe("corrected age", () => {
  const born = (birthDate: string, gestationWeeks?: number, gestationDays?: number) => ({ birthDate, gestationWeeks, gestationDays });
  it("counts back from 40 weeks for a child born before 37", () => {
    const result = correctedAge(born("2026-07-01", 34, 2), today);
    expect(result).toEqual({ kind: "corrected", from: "2026-08-10", weeksEarly: 5, daysEarly: 5 });
    expect(ageText("2026-07-01", today)).toBe("6 tháng 5 ngày");
    expect(ageText("2026-08-10", today)).toBe("4 tháng 27 ngày");
  });
  it("leaves term births alone, including 37 weeks", () => {
    expect(correctedAge(born("2026-07-01", 40), today).kind).toBe("none");
    expect(correctedAge(born("2026-07-01", 37), today).kind).toBe("none");
    expect(correctedAge(born("2026-07-01", 36, 6), today).kind).toBe("corrected");
  });
  it("asks for what is missing instead of guessing", () => {
    expect(correctedAge(born("2026-07-01"), today)).toEqual({ kind: "missing", need: ["gestation"] });
    expect(correctedAge(born("", 32), today)).toEqual({ kind: "missing", need: ["birthDate"] });
    expect(correctedAge(born(""), today)).toEqual({ kind: "missing", need: ["birthDate", "gestation"] });
  });
  it("stops at the second birthday", () => {
    expect(correctedAge(born("2025-01-07", 32), today).kind).toBe("corrected");
    expect(correctedAge(born("2025-01-06", 32), today).kind).toBe("none");
    expect(correctedAge(born("2024-01-01"), today).kind).toBe("none");
  });
  it("handles leap days, the year boundary and a future birth date", () => {
    expect(correctedAge(born("2024-02-29", 32), "2026-02-27").kind).toBe("corrected");
    expect(correctedAge(born("2024-02-29", 32), "2026-02-28").kind).toBe("none");
    expect(correctedAge(born("2027-12-20", 34), today).kind).toBe("none"); // born in the future
    expect(correctedAge(born("2026-12-20", 30), today)).toEqual({ kind: "before-due", dueDate: "2027-02-28", weeksLeft: 8 });
  });
  it("uses the Vietnamese calendar day", () => {
    // 18:00 UTC on 5 January is already 6 January in Ho Chi Minh City.
    expect(formatLocalISODate(new Date("2027-01-05T18:00:00Z"))).toBe(today);
  });
});

describe("development records", () => {
  it("validates status dates", () => {
    expect(valid(stone("a"), stone("b", { status: "not-yet", observedDate: "", achievedDate: "" }), stone("c", { status: "emerging", achievedDate: "" }), memory("m"), { id: "cdc-2-0", kind: "hidden" })).not.toThrow();
    for (const bad of [{ status: "not-yet" }, { status: "emerging" }, { observedDate: "", achievedDate: "" }, { achievedDate: "2026-10-01" }, { name: " " }, { observedDate: "2026-02-30" }]) {
      expect(valid(stone("a", bad as Partial<Milestone>))).toThrow();
    }
    expect(valid(memory("m", { childIds: [] }))).toThrow();
    expect(valid(memory("m", { photoIds: ["1", "2", "3", "4", "5", "6", "7"] }))).toThrow();
    expect(valid(stone("a"), stone("a"))).toThrow();
  });
  it("blocks future dates, dates before birth and a repeated milestone per child", () => {
    const kids = [child()];
    expect(developmentProblem([], [stone("a", { achievedDate: "2027-01-07" })], kids, today)).toContain("tương lai");
    expect(developmentProblem([], [memory("m", { date: "2026-06-01" })], kids, today)).toContain("ngày sinh");
    expect(developmentProblem([stone("a")], [stone("b", { name: " tự ngồi A " })], kids, today)).toContain("đã có");
    expect(developmentProblem([stone("a")], [stone("b", { name: "Tự ngồi a", childId: "mochi" })], kids, today)).toBeNull();
    expect(developmentProblem([stone("a")], [stone("a", { note: "sửa" })], kids, today)).toBeNull();
  });
  it("saving twice adds nothing and keeps other records", () => {
    const once = upsertDevelopment([memory("m")], [stone("a")]);
    expect(upsertDevelopment(once, [stone("a")])).toEqual(once);
  });
  it("unlinks memories and keeps photos that are still shown", () => {
    const before: DevEntry[] = [stone("a", { photoIds: ["p1", "p2"] }), stone("b", { childId: "mochi", photoIds: ["p1"] }), memory("m", { milestoneId: "a", photoIds: ["p3"] })];
    const after = removeDevelopment(before, "a");
    expect(after.find(e => e.id === "m")).toMatchObject({ milestoneId: "" });
    expect(orphanedPhotos(before, after)).toEqual(["p2"]);
    expect(orphanedPhotos(before, after, ["p2"])).toEqual([]);
  });
});

describe("timeline", () => {
  const entries = [
    stone("old", { achievedDate: "2025-12-31", observedDate: "" }), stone("new", { achievedDate: "2027-01-01" }),
    stone("emerging", { status: "emerging", observedDate: "2027-01-02", achievedDate: "", category: "language" }),
    stone("none", { status: "not-yet", observedDate: "", achievedDate: "" }), stone("other", { childId: "mochi" }), memory("m", { childIds: ["matcha", "mochi"] }),
  ];
  const ids = (filter = {}) => timeline(entries, ["matcha"], filter).flatMap(g => g.items.map(i => i.id));
  it("sorts, groups by month and filters; undated records stay out", () => {
    expect(ids()).toEqual(["emerging", "new", "old"]);
    expect(ids({ oldestFirst: true })).toEqual(["old", "new", "emerging"]);
    expect(timeline(entries, ["matcha"]).map(g => g.month)).toEqual(["2027-01", "2025-12"]);
    expect(ids({ year: "2025" })).toEqual(["old"]);
    expect(ids({ month: "01", category: "language" })).toEqual(["emerging"]);
    expect(ids({ status: "achieved" })).toEqual(["new", "old"]);
  });
  it("keeps children apart; a shared memory shows for both", () => {
    expect(recentAchieved(entries, ["mochi"], 5).map(m => m.id)).toEqual(["other"]);
    expect(memoriesOf(entries, ["mochi"])).toHaveLength(1);
  });
});

describe("templates and photos", () => {
  it("has sourced, unique templates in every age group", () => {
    expect(new Set(MILESTONE_TEMPLATES.map(t => t.id)).size).toBe(MILESTONE_TEMPLATES.length);
    for (const [group] of AGE_GROUPS) expect(MILESTONE_TEMPLATES.some(t => t.group === group)).toBe(true);
    for (const t of MILESTONE_TEMPLATES) expect(t.url).toMatch(/^https:\/\/www\.cdc\.gov\/act-early\/milestones\/[\w-]+\.html$/);
  });
  it("accepts only pictures of a sensible size", () => {
    expect(photoProblem({ type: "image/heic", size: 1000 })).toBeNull();
    expect(photoProblem({ type: "application/pdf", size: 1000 })).not.toBeNull();
    expect(photoProblem({ type: "image/jpeg", size: PHOTO_INPUT_LIMIT + 1 })).not.toBeNull();
  });
});

describe("P5 migration", () => {
  const sql = readFileSync("supabase/family-care-p5.sql", "utf8");
  it("only widens the two checks and keeps every earlier name", () => {
    for (const name of ["library", "meals-[0-9]{4}", "care-[0-9]{4}-(0[1-9]|1[0-2])", "health-(growth|plans|vaccines|[0-9]{4})", "development", "image-", "photo-"]) expect(sql).toContain(name);
    expect(sql).not.toMatch(/DROP TABLE|DELETE|TRUNCATE|UPDATE |POLICY|GRANT |REVOKE|DROP COLUMN|ROW LEVEL/);
  });
});
