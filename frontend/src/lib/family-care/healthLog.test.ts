import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ageText, filterLogs, growthSeries, healthKey, healthProblem, latestMetric, logTitle, upcomingFollowUps, upsertHealth, validateHealth,
  type GrowthRecord, type HealthEntry, type HealthLog, type MedicalVisit, type MedicationIntake, type MedicationRecord,
} from "./healthLog";
import { emptyLibrary, validateLibrary } from "./familyCare";

const at = (date: string, time = "08:00") => `${date}T${time}+07:00`;
const now = Date.parse(at("2027-01-06", "12:00"));
const growth = (id: string, date: string, values: Partial<GrowthRecord>, childId = "matcha"): GrowthRecord =>
  ({ id, childId, at: at(date), note: "", kind: "growth", weightKg: null, heightCm: null, headCm: null, ...values });
const log = (id: string, extra: Partial<HealthLog> = {}): HealthLog =>
  ({ id, childId: "matcha", at: at("2027-01-05"), note: "", kind: "log", symptoms: ["fever"], other: "", temperature: 38.2, condition: "watch", episodeId: "", ...extra });
const visit = (id: string, followUp: string, childId = "matcha"): MedicalVisit =>
  ({ id, childId, at: at("2027-01-05", "00:00"), note: "", kind: "visit", place: "Phòng khám", doctor: "", reason: "", conclusion: "", advice: "", followUp, episodeId: "" });
const intake = (id: string): MedicationIntake => ({ id, childId: "matcha", at: at("2027-01-05"), note: "", kind: "intake", medicationId: "m1", name: "Thuốc A", amount: "" });
const prescription: MedicationRecord = { id: "m1", childId: "matcha", at: at("2027-01-01", "00:00"), note: "", kind: "medication", name: "Thuốc A", instructions: "Theo đơn", startDate: "", endDate: "", prescriber: "" };

describe("growth", () => {
  const entries = [
    growth("b", "2027-01-05", { weightKg: 10.4 }), growth("a", "2026-09-01", { weightKg: 9.9, heightCm: 75 }),
    growth("c", "2027-01-05", { weightKg: 9 }, "mochi"), growth("old", "2025-01-01", { weightKg: 4 }),
  ];
  it("compares each measurement with its own previous value and keeps missing ones empty", () => {
    expect(latestMetric(entries, "matcha", "weightKg")).toEqual({ value: 10.4, date: "2027-01-05", delta: 0.5, previousDate: "2026-09-01" });
    expect(latestMetric(entries, "matcha", "heightCm")).toMatchObject({ value: 75, delta: null });
    expect(latestMetric(entries, "matcha", "headCm")).toBeNull();
  });
  it("charts measured points in time order, limited to the range and the chosen children", () => {
    const rows = growthSeries(entries, ["matcha", "mochi"], "weightKg", 6, "2027-01-06");
    expect(rows.map(r => [r.matcha, r.mochi])).toEqual([[9.9, undefined], [10.4, 9]]);
    expect(growthSeries(entries, ["matcha"], "weightKg", 0, "2027-01-06")).toHaveLength(3);
    expect(growthSeries(entries, ["matcha"], "heightCm", 3, "2027-01-06")).toEqual([]);
  });
  it("rejects empty records, impossible values and a second measurement at the same moment", () => {
    for (const bad of [{}, { weightKg: 0 }, { weightKg: 1050 }, { heightCm: 5 }]) {
      expect(() => validateHealth({ version: 1, entries: [growth("x", "2027-01-05", bad)] }, "growth")).toThrow();
    }
    expect(healthProblem(entries, [growth("new", "2027-01-05", { weightKg: 10 })], now)).toContain("đúng thời điểm");
    expect(healthProblem(entries, [growth("b", "2027-01-05", { weightKg: 10 })], now)).toBeNull();
    expect(healthProblem([], [growth("f", "2027-02-01", { weightKg: 10 })], now)).toContain("tương lai");
  });
  it("reads age from the birth date only", () => {
    expect(ageText("2025-11-06", "2027-01-06")).toBe("1 tuổi 2 tháng");
    expect(ageText("2026-12-27", "2027-01-06")).toBe("10 ngày");
    expect(ageText("2026-01-31", "2026-02-28")).toBe("1 tháng");
    expect(ageText("", "2027-01-06")).toBe("");
  });
});

describe("health records", () => {
  it("partitions by document and refuses a wrong one or an unknown kind", () => {
    expect([growth("g", "2027-01-05", {}), prescription, log("l"), intake("i")].map(healthKey)).toEqual(["growth", "plans", "2027", "2027"]);
    expect(validateHealth({ version: 1, entries: [log("l"), visit("v", ""), intake("i")] }, "2027").entries).toHaveLength(3);
    expect(() => validateHealth({ version: 1, entries: [log("l")] }, "2026")).toThrow();
    expect(() => validateHealth({ version: 1, entries: [log("l"), log("l")] }, "2027")).toThrow();
    expect(() => validateHealth({ version: 1, entries: [log("l", { temperature: 99 })] }, "2027")).toThrow();
    expect(() => validateHealth({ version: 1, entries: [{ ...log("l"), kind: "dose" }] }, "2027")).toThrow();
    expect(validateHealth({ version: 1, entries: [prescription] }, "plans").entries).toHaveLength(1);
  });
  it("does not duplicate on a repeated save or a repeated dose, and keeps episodes per child", () => {
    const once = upsertHealth([], [intake("i")]);
    expect(upsertHealth(once, [intake("i")])).toHaveLength(1);
    expect(healthProblem(once, [intake("j")], now)).toContain("đã được ghi nhận");
    const episode: HealthEntry = { id: "e1", childId: "mochi", at: at("2027-01-01"), note: "", kind: "episode", title: "Cảm", closed: false };
    expect(healthProblem([episode], [log("l", { episodeId: "e1" })], now)).toContain("bé khác");
  });
  it("searches and filters without interpreting anything", () => {
    const entries = [log("a"), log("b", { at: at("2027-01-02"), symptoms: ["other"], other: "Đau bụng", temperature: null }), log("c", { childId: "mochi", symptoms: ["cough"] })];
    const none = { childId: "", symptom: "", from: "", to: "", query: "" };
    expect(filterLogs(entries, { ...none, childId: "matcha" }).map(e => e.id)).toEqual(["a", "b"]);
    expect(filterLogs(entries, { ...none, symptom: "cough" }).map(e => e.id)).toEqual(["c"]);
    expect(filterLogs(entries, { ...none, from: "2027-01-03" }).map(e => e.id).sort()).toEqual(["a", "c"]);
    expect(filterLogs(entries, { ...none, query: "đau BỤNG" }).map(e => e.id)).toEqual(["b"]);
    expect(logTitle(log("a"))).toBe("Sốt · 38,2°C");
  });
  it("shows only follow-up dates the parent entered that have not passed", () => {
    const entries = [visit("a", "2027-01-20"), visit("b", "2027-01-10"), visit("c", "2027-01-01"), visit("d", "2027-01-08", "mochi")];
    expect(upcomingFollowUps(entries, ["matcha"], "2027-01-06").map(v => v.id)).toEqual(["b", "a"]);
    expect(upcomingFollowUps(entries, ["matcha", "mochi"], "2027-01-06").map(v => v.id)).toEqual(["d", "b", "a"]);
    expect(upcomingFollowUps([], ["matcha"], "2027-01-06")).toEqual([]);
  });
});

describe("optional birth details", () => {
  const child = { id: "c1", fullName: "", avatar: "", photoId: "", nickname: "Matcha", birthDate: "", gender: "", color: "mint", note: "", allergies: [], likes: [], dislikes: [], archived: false };
  const check = (extra: object) => () => validateLibrary({ ...emptyLibrary(), children: [{ ...child, ...extra }] });
  it("accepts earlier profiles and bounded new fields only", () => {
    expect(check({})).not.toThrow();
    expect(check({ gestationWeeks: 34, gestationDays: 5, birthWeightKg: 2.1, birthLengthCm: 44, birthType: "twin", history: "" })).not.toThrow();
    expect(check({ gestationWeeks: 60 })).toThrow();
    expect(check({ birthWeightKg: 2100 })).toThrow();
    expect(check({ birthType: "x" })).toThrow();
  });
});

describe("P3 migration", () => {
  const sql = readFileSync("supabase/family-care-p3.sql", "utf8");
  it("only widens the document name check and keeps every earlier name", () => {
    for (const name of ["library", "meals-[0-9]{4}", "care-[0-9]{4}-(0[1-9]|1[0-2])", "health-(growth|plans|[0-9]{4})", "image-"]) expect(sql).toContain(name);
    expect(sql).not.toMatch(/DROP TABLE|DELETE|TRUNCATE|UPDATE|POLICY|GRANT|REVOKE|DROP COLUMN|ROW LEVEL/);
  });
});

describe("P2 schema contract", () => {
  const sql = readFileSync("supabase/family-care-p2.sql", "utf8");
  it("only widens the document name check", () => {
    expect(sql).toContain("care-[0-9]{4}-(0[1-9]|1[0-2])");
    expect(sql).not.toMatch(/DROP TABLE|DELETE|TRUNCATE|UPDATE|POLICY|GRANT|REVOKE|DROP COLUMN|ROW LEVEL/);
  });
});
