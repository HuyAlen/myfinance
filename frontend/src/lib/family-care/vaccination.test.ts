import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { healthKey, healthProblem, validateHealth, type HealthEntry, type MedicalVisit, type VaccineRecord } from "./healthLog";
import { careEvents, completedOn, counts, dueText, orderGroups, familyReminders, groupEvents, groupShots, isConsult, pendingEvents, vaccinesOf, vaccineStatus } from "./vaccination";
import { loadFamily, familySnapshot, publishFamily } from "./reminderStore";

const today = "2027-01-06";
const now = Date.parse("2027-01-06T12:00:00+07:00");
const shot = (id: string, extra: Partial<VaccineRecord> = {}): VaccineRecord =>
  ({ id, childId: "matcha", at: "2027-01-01T08:00+07:00", note: "", kind: "vaccine", name: "Vắc xin A", dose: "Mũi 1", place: "", dueDate: "2027-01-10", time: "", doneDate: "", ...extra });
const visit = (id: string, followUp: string): MedicalVisit =>
  ({ id, childId: "matcha", at: "2027-01-05T00:00+07:00", note: "", kind: "visit", place: "Phòng khám", doctor: "", reason: "", conclusion: "", advice: "", followUp, episodeId: "" });

describe("vaccination status", () => {
  it("only compares the dates the parent entered with today", () => {
    expect(vaccineStatus(shot("a", { dueDate: "2027-01-05" }), today)).toBe("overdue");
    expect(vaccineStatus(shot("a", { dueDate: today }), today)).toBe("upcoming");
    expect(vaccineStatus(shot("a", { dueDate: "2027-02-05" }), today)).toBe("upcoming");
    expect(vaccineStatus(shot("a", { dueDate: "2027-02-06" }), today)).toBe("scheduled");
    expect(vaccineStatus(shot("a", { dueDate: "2027-01-05", doneDate: "2027-01-05" }), today)).toBe("done");
  });
  it("keeps each child's records separate, newest first", () => {
    const entries = [shot("a", { dueDate: "2026-05-01", doneDate: "2026-05-02" }), shot("b"), shot("c", { childId: "mochi" })];
    expect(vaccinesOf(entries, ["matcha"]).map(v => v.id)).toEqual(["b", "a"]);
  });
});

describe("vaccination records", () => {
  it("lives in its own document and needs a name and a date", () => {
    expect(healthKey(shot("a"))).toBe("vaccines");
    expect(validateHealth({ version: 1, entries: [shot("a"), shot("b", { dueDate: "", doneDate: "2027-01-02" })] }, "vaccines").entries).toHaveLength(2);
    for (const bad of [{ name: " " }, { dueDate: "", doneDate: "" }, { time: "25:00" }, { dueDate: "2027-13-01" }]) {
      expect(() => validateHealth({ version: 1, entries: [shot("a", bad)] }, "vaccines")).toThrow();
    }
    expect(() => validateHealth({ version: 1, entries: [shot("a")] }, "plans")).toThrow();
  });
  it("blocks a repeat of the same shot and a done date in the future", () => {
    expect(healthProblem([shot("a")], [shot("b", { name: " vắc xin a " })], now)).toContain("đã có");
    expect(healthProblem([shot("a")], [shot("b", { childId: "mochi" })], now)).toBeNull();
    expect(healthProblem([shot("a")], [shot("a", { doneDate: today })], now)).toBeNull();
    expect(healthProblem([], [shot("a", { doneDate: "2027-01-07" })], now)).toContain("tương lai");
  });
});

describe("appointments and reminders", () => {
  const entries: HealthEntry[] = [
    shot("late", { dueDate: "2027-01-01" }), shot("today", { dose: "Mũi 2", dueDate: today, time: "09:00" }), shot("later", { dose: "Mũi 3", dueDate: "2027-03-01" }),
    shot("done", { dose: "Mũi 0", dueDate: "2027-01-03", doneDate: "2027-01-03" }), visit("v", "2027-01-12"), visit("old", "2027-01-02"),
  ];
  it("lists what is ahead plus unmarked passed shots, without copying records", () => {
    expect(pendingEvents(entries, ["matcha"], today).map(e => e.id)).toEqual(["late", "today", "v", "later"]);
    expect(careEvents(entries, ["matcha"])).toHaveLength(6);
    expect(careEvents(entries, ["mochi"])).toEqual([]);
  });
  it("reminds within the lead time, with a key that changes when the appointment moves", () => {
    const reminders = familyReminders(entries, ["matcha"], today, 7);
    expect(reminders.map(r => [r.id, r.overdue, r.now])).toEqual([["late", true, true], ["today", false, true], ["v", false, false]]);
    expect(reminders[2].href).toBe("/family-care?tab=health");
    expect(reminders[0].key).toBe("family:vaccine:late:2027-01-01:overdue");
    expect(familyReminders([shot("v1", { dueDate: "2027-01-09" })], ["matcha"], today, 7)[0].key)
      .not.toBe(familyReminders([shot("v1", { dueDate: "2027-01-11" })], ["matcha"], today, 7)[0].key);
    expect(familyReminders(entries, ["matcha"], today, 3).map(r => r.id)).toEqual(["late", "today"]);
  });
});

describe("shared cards for several children", () => {
  const pair = [shot("a"), shot("b", { childId: "mochi", name: " vắc xin a " })];
  it("groups existing records without changing them", () => {
    const copy = structuredClone(pair), groups = groupShots(pair);
    expect(groups).toHaveLength(1);
    expect(groups[0].records.map(r => r.id)).toEqual(["a", "b"]);
    expect(pair).toEqual(copy);
  });
  it("keeps another dose, another day and a consultation apart", () => {
    expect(groupShots([...pair, shot("c", { childId: "mochi", dose: "Mũi 2" }), shot("d", { childId: "mochi", dueDate: "2027-01-11" }), shot("e", { childId: "mochi", consult: true })])).toHaveLength(4);
    expect(groupShots([shot("a"), shot("f")])).toHaveLength(2);
  });
  it("stays one card when one child is vaccinated, and only the other stays pending", () => {
    const mixed = [pair[0], { ...pair[1], doneDate: today }];
    expect(groupShots(mixed)).toHaveLength(1);
    expect(groupEvents(pendingEvents(mixed, ["matcha", "mochi"], today))[0].childIds).toEqual(["matcha"]);
  });
  it("announces a shared appointment once, naming both", () => {
    const reminders = familyReminders(pair, ["matcha", "mochi"], today, 7);
    expect(reminders.map(r => [r.childIds, r.key])).toEqual([[["matcha", "mochi"], "family:vaccine:a+b:2027-01-10:soon"]]);
  });
  it("never counts a consultation as a shot, including ones saved before the field", () => {
    const ask = shot("q", { name: "Tư vấn vắc xin thương hàn", dose: "", doneDate: today });
    expect(isConsult(ask)).toBe(true);
    expect(counts(ask, today, "done")).toBe(false);
    expect(careEvents([ask], ["matcha"])[0].title).not.toContain("Tiêm ");
    expect(validateHealth({ version: 1, entries: [{ ...ask, consult: true }] }, "vaccines").entries).toHaveLength(1);
  });
});

describe("duplicate doses", () => {
  it("gives a numbered dose once per child, on any day", () => {
    expect(healthProblem([shot("a")], [shot("b", { name: "vắc  xin a", dueDate: "2027-03-01" })], now)).toContain("đã có");
    expect(healthProblem([shot("a", { dose: "" })], [shot("b", { dose: "", dueDate: "2028-01-10" })], now)).toBeNull();
  });
  it("still lets a record saved twice earlier be marked done", () => {
    const old = [shot("a"), shot("b", { dueDate: "2027-03-01" })];
    expect(healthProblem(old, [shot("a", { doneDate: today })], now)).toBeNull();
    expect(healthProblem(old, [shot("b", { dueDate: "2027-04-01" })], now)).toBeNull();
  });
});

describe("timeline order", () => {
  const ids = ["mochi", "matcha"];
  const at = (id: string, dueDate: string, extra: Partial<VaccineRecord> = {}) => shot(id, { name: id, dueDate, ...extra });
  const names = (list: ReturnType<typeof orderGroups>["open"]) => list.map(g => g.records[0].name);
  const order = (records: VaccineRecord[], kids = ids) => orderGroups(groupShots(vaccinesOf(records, kids)));

  it("lists overdue, today, then ahead across years, and finished cards latest first", () => {
    const records = [
      at("next-year", "2028-02-01"), at("ahead", "2027-02-01"), at("today", today), at("late", "2026-11-01"), at("later-late", "2027-01-01"),
      at("old", "2026-03-01", { doneDate: "2026-03-05" }), at("recent", "2026-01-01", { doneDate: "2027-01-02" }),
    ];
    const { open, done } = order(records, ["matcha"]);
    expect(names(open)).toEqual(["late", "later-late", "today", "ahead", "next-year"]);
    expect(names(done)).toEqual(["recent", "old"]);
  });
  it("keeps a partly finished card waiting until everyone is done", () => {
    const pair = [at("a", "2027-02-01", { name: "A", doneDate: "2027-01-02" }), at("b", "2027-02-01", { name: "A", childId: "mochi" })];
    expect(order(pair).done).toEqual([]);
    const finished = order([pair[0], { ...pair[1], doneDate: "2027-01-04" }]);
    expect(finished.open).toEqual([]);
    expect(completedOn(finished.done[0])).toBe("2027-01-04");
  });
  it("lists the children in the same order on every card, and splits a moved child off", () => {
    const records = [at("z1", "2027-03-01", { name: "A" }), at("a1", "2027-03-01", { name: "A", childId: "mochi" }),
      at("a2", "2027-04-01", { name: "B" }), at("z2", "2027-04-01", { name: "B", childId: "mochi" })];
    expect(order(records).open.map(g => g.records.map(r => r.childId))).toEqual([ids, ids]);
    expect(groupEvents(careEvents(records, ids)).map(e => e.childIds)).toEqual([ids, ids]);
    const moved = order([{ ...records[0], dueDate: "2027-02-01" }, ...records.slice(1)]).open;
    expect(moved.map(g => [g.date, g.records.map(r => r.childId)])).toEqual([["2027-02-01", ["matcha"]], ["2027-03-01", ["mochi"]], ["2027-04-01", ids]]);
    expect(order(records, ["mochi"]).open.map(g => g.records.length)).toEqual([1, 1]);
  });
  it("orders one day by hour then name, and words the distance", () => {
    expect(names(order([at("b", "2027-02-01", { time: "08:00" }), at("c", "2027-02-01", { time: "14:00" }), at("a", "2027-02-01", { time: "14:00" })], ["matcha"]).open)).toEqual(["b", "a", "c"]);
    expect([dueText("2027-01-01", today).text, dueText(today, today).text, dueText("2027-01-10", today).text]).toEqual(["quá hẹn 5 ngày", "hôm nay", "còn 4 ngày"]);
  });
});

describe("reminder store", () => {
  it("keeps the last copy when a refresh fails and takes what the page saved", async () => {
    publishFamily("u1", [], [shot("a")], 0);
    await loadFamily("u1", async () => { throw new Error("offline"); }, 10 * 60_000);
    expect(familySnapshot("u1").entries).toHaveLength(1);
    expect(familySnapshot("u2").entries).toEqual([]);
  });
});

describe("P4 migration", () => {
  const sql = readFileSync("supabase/family-care-p4.sql", "utf8");
  it("only widens the document name check and keeps every earlier name", () => {
    for (const name of ["library", "meals-[0-9]{4}", "care-[0-9]{4}-(0[1-9]|1[0-2])", "health-(growth|plans|vaccines|[0-9]{4})", "image-"]) expect(sql).toContain(name);
    expect(sql).not.toMatch(/DROP TABLE|DELETE|TRUNCATE|UPDATE|POLICY|GRANT|REVOKE|DROP COLUMN|ROW LEVEL/);
  });
});
