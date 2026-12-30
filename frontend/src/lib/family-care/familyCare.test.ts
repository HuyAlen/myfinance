import { describe, expect, it } from "vitest";
import {
  addMonths, allergyMatches, applyTemplate, copyDay, copyWeek, emptyLibrary, emptyMeals, entriesOn, findDuplicate, monthDates, placeEntry,
  planCopy, shiftEntry, splitWords, templateFromWeek, validateLibrary, validateMeals, weekDates, type Child, type Food, type MealEntry,
} from "./familyCare";

const child = (id: string, over: Partial<Child> = {}): Child => ({
  id, nickname: id, fullName: "", birthDate: "", gender: "", color: "mint", avatar: "", photoId: "", note: "",
  allergies: [], likes: [], dislikes: [], archived: false, ...over,
});
const food = (over: Partial<Food> = {}): Food => ({
  id: "f1", name: "Cháo gà", photoId: "", category: "Cháo", ingredients: ["gạo", "thịt gà"], recipe: "", prepMinutes: null,
  note: "", favorite: false, allergyTags: [], archived: false, ...over,
});
const meal = (id: string, date: string, over: Partial<MealEntry> = {}): MealEntry => ({
  id, date, slot: "lunch", slotName: "", foodId: "f1", foodName: "Cháo gà", childIds: ["matcha"], note: "", childNotes: {}, ...over,
});
const active = new Set(["matcha", "mochi"]);
let n = 0;
const newId = () => "new" + n++;

describe("family calendar", () => {
  it("starts weeks on Monday across months and years", () => {
    expect(weekDates("2027-01-01")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    const month = monthDates("2027-02-10");
    expect(month[0]).toBe("2027-02-01");
    expect(month.length % 7).toBe(0);
    expect(month.at(-1)).toBe("2027-02-28");
  });
});

describe("meal plan", () => {
  it("shares one dish between children with separate portions, and filters by child", () => {
    const shared = meal("a", "2027-01-04", { childIds: ["matcha", "mochi"], childNotes: { mochi: "nửa bát" } });
    expect(entriesOn([shared], "2027-01-04", "mochi")).toHaveLength(1);
    expect(entriesOn([shared], "2027-01-04", "new-baby")).toHaveLength(0);
    expect(validateMeals({ version: 1, entries: [shared] }, 2027).entries[0].childIds).toEqual(["matcha", "mochi"]);
  });
  it("reorders inside a meal and places a dragged dish", () => {
    const list = [meal("a", "2027-01-04"), meal("b", "2027-01-04", { foodId: "f2" }), meal("c", "2027-01-04", { slot: "dinner" })];
    expect(shiftEntry(list, "b", -1).map(e => e.id)).toEqual(["b", "a", "c"]);
    expect(shiftEntry(list, "a", -1).map(e => e.id)).toEqual(["a", "b", "c"]);
    expect(placeEntry(list, { ...list[2], slot: "lunch" }, "b").map(e => e.id)).toEqual(["a", "c", "b"]);
  });
  it("detects the same dish for the same child only", () => {
    const list = [meal("a", "2027-01-04")];
    expect(findDuplicate(list, meal("x", "2027-01-04"))?.id).toBe("a");
    expect(findDuplicate(list, meal("x", "2027-01-04", { childIds: ["mochi"] }))).toBeUndefined();
    expect(findDuplicate(list, meal("x", "2027-01-04", { slot: "dinner" }))).toBeUndefined();
  });
});

describe("copy and templates", () => {
  const source = meal("s", "2027-01-04", { childIds: ["matcha", "mochi"], childNotes: { matcha: "1 bát" } });
  it("skips duplicates by default and never doubles a dish for a child", () => {
    const existing = [source, meal("t", "2027-01-05", { childIds: ["matcha"], note: "đã có" })];
    const plan = planCopy(existing, copyDay(existing, "2027-01-04", "2027-01-05"), active, "skip", newId);
    expect(plan).toMatchObject({ duplicates: 1, replaced: 0 });
    expect(plan.entries.find(e => e.id === "t")?.note).toBe("đã có");
    expect(plan.added).toHaveLength(1);
    expect((plan.added[0] as MealEntry).childIds).toEqual(["mochi"]);
    const again = planCopy(plan.entries, copyDay(existing, "2027-01-04", "2027-01-05"), active, "skip", newId);
    expect(again.added).toHaveLength(0);
    expect(again.entries).toEqual(plan.entries);
  });
  it("replaces only when asked, keeping other children on the old entry", () => {
    const existing = [source, meal("t", "2027-01-05", { childIds: ["matcha", "other"], childNotes: { matcha: "x", other: "y" } })];
    const plan = planCopy(existing, copyDay(existing, "2027-01-04", "2027-01-05"), active, "replace", newId);
    expect(plan.replaced).toBe(1);
    expect(plan.entries.find(e => e.id === "t")).toMatchObject({ childIds: ["other"], childNotes: { other: "y" } });
    expect(plan.added).toHaveLength(1);
  });
  it("copies a week by weekday, into another year, and drops archived children", () => {
    const list = [meal("a", "2026-12-28"), meal("b", "2027-01-03", { childIds: ["gone"] })];
    const incoming = copyWeek(list, "2026-12-30", "2027-01-06");
    expect(incoming.map(i => i.date)).toEqual(["2027-01-04", "2027-01-10"]);
    const plan = planCopy(list, incoming, active, "skip", newId);
    expect(plan.added.map(e => e.date)).toEqual(["2027-01-04"]);
    expect(plan.dropped).toBe(1);
  });
  it("saves a week as a template and applies it to another week", () => {
    const template = { id: "t1", name: "Tuần mẫu", items: templateFromWeek([source], "2027-01-06") };
    expect(template.items[0]).toMatchObject({ weekday: 0 });
    expect("date" in template.items[0]).toBe(false);
    expect(applyTemplate(template, "2027-02-10")[0].date).toBe("2027-02-08");
    expect(validateLibrary({ ...emptyLibrary(), templates: [template] }).templates).toHaveLength(1);
  });
});

describe("allergy keywords", () => {
  const children = [child("matcha", { allergies: ["Tôm", "sữa bò"] }), child("mochi")];
  it("matches whole words the parent recorded and never infers", () => {
    expect(allergyMatches(food({ ingredients: ["tôm tươi"] }), children)).toEqual([{ child: children[0], terms: ["Tôm"] }]);
    expect(allergyMatches(food({ allergyTags: ["Sữa bò"] }), children)).toHaveLength(1);
    expect(allergyMatches(food({ ingredients: ["tôi", "sữa đậu nành", "bò"] }), children)).toEqual([]);
    expect(allergyMatches(food(), children)).toEqual([]);
  });
});

describe("validation", () => {
  it("accepts empty documents and rejects broken ones", () => {
    expect(validateLibrary(emptyLibrary())).toBeTruthy();
    expect(validateMeals(emptyMeals(), 2027)).toBeTruthy();
    expect(() => validateMeals({ version: 1, entries: [meal("a", "2026-01-01")] }, 2027)).toThrow();
    expect(() => validateMeals({ version: 1, entries: [meal("a", "2027-01-01", { childIds: [] })] }, 2027)).toThrow();
    expect(() => validateMeals({ version: 1, entries: [meal("a", "2027-01-01"), meal("a", "2027-01-02")] }, 2027)).toThrow();
    expect(() => validateLibrary({ ...emptyLibrary(), children: [child("a", { birthDate: "2027-13-01" })] })).toThrow();
    expect(splitWords("tôm, cua;\n tôm ,")).toEqual(["tôm", "cua"]);
  });
});
