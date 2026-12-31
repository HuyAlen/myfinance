import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category, Transaction } from "@/src/types/finance";
import type { Child } from "../familyCare";
import type { HealthEntry } from "../healthLog";
import { emptyExpenses, expenseRows, putLink, summarize } from "../expenses";
import { ALL_TIME, buildReport, defaultSections, reportRange, SECTIONS, type ReportOptions, type ReportSources, type ReportType } from "./build";
import { chartSvg } from "./chart";
import { cellText, type Block, type ReportDoc } from "./model";
import { buildPdf, pdfDefinition, wrappable } from "./pdf";
import { buildXlsx, excelDate, reportSheets } from "./xlsx";
import { crc32, zipWriter } from "./zip";

const child = (id: string, nickname: string, extra: Partial<Child> = {}): Child => ({ id, nickname, fullName: "", birthDate: "2025-07-01", gender: "female", color: "mint", avatar: "", photoId: "", note: "", allergies: [], likes: [], dislikes: [], archived: false, ...extra });
const kids = [child("a", "Matcha", { gestationWeeks: 34, gestationDays: 0, allergies: ["đậu phộng"] }), child("b", "Mochi", { birthDate: "" })];
const health: HealthEntry[] = [
  { id: "g0", childId: "a", at: "2025-12-01T08:00", note: "", kind: "growth", weightKg: 6, heightCm: 60, headCm: null },
  { id: "g1", childId: "a", at: "2026-02-01T08:00", note: "", kind: "growth", weightKg: 7, heightCm: null, headCm: null },
  { id: "g2", childId: "a", at: "2026-05-01T08:00", note: "", kind: "growth", weightKg: 7.5, heightCm: 66, headCm: null },
  { id: "v1", childId: "a", at: "2026-03-01T08:00", note: "Sốt nhẹ", kind: "vaccine", name: "Vắc xin A", dose: "1", place: "Trạm y tế", dueDate: "2026-03-01", time: "", doneDate: "2026-03-02" },
  { id: "v2", childId: "a", at: "2026-04-01T08:00", note: "", kind: "vaccine", name: "Vắc xin B", dose: "1", place: "", dueDate: "2026-07-01", time: "08:30", doneDate: "", cost: 650_000 },
  { id: "v3", childId: "b", at: "2026-04-01T08:00", note: "", kind: "vaccine", name: "Vắc xin C", dose: "", place: "", dueDate: "2026-04-10", time: "", doneDate: "2026-04-10" },
];
const categories: Category[] = [{ id: "kid", name: "Con cái", type: "expense", planningGroup: "variable" }];
const tx = (id: string, amount: number, date = "2026-06-05", note = id): Transaction => ({ id, type: "expense", amount, categoryId: "kid", walletId: "w", note, date });
const transactions = [tx("t1", 1_000_001), tx("t2", 300_000, "2026-06-10", "=HYPERLINK(\"http://x\")"), tx("old", 99_000, "2025-01-05")];
const doc = putLink(emptyExpenses(), { scope: "s", txId: "t1", base: 1_000_001, portion: 1_000_001, mode: "equal", kids: ["a", "b"], values: [], group: "", records: [], refunds: [] });
const sources: ReportSources = {
  children: kids, foods: [{ id: "f", name: "Cháo đậu", photoId: "", category: "Cháo", ingredients: ["đậu phộng"], recipe: "", prepMinutes: null, note: "", favorite: false, allergyTags: [], archived: false }],
  health, dev: [], meals: [{ id: "m1", date: "2026-06-15", slot: "lunch", slotName: "", foodId: "f", foodName: "Cháo đậu", childIds: ["a", "b"], note: "Nghiền kỹ", childNotes: {} }],
  finance: { doc, scope: "s", data: { transactions, categories, wallets: [{ id: "w", name: "Tiền mặt", type: "cash", balance: 0 }], budgets: [{ id: "bg", categoryId: "kid", month: "2026-06", limitAmount: 2_000_000 }], goals: [], savings: [] } },
  images: {}, today: "2026-06-15", generated: "Lập lúc 09:00 ngày 15/06/2026",
};
const june = { from: "2026-06-01", to: "2026-06-30" };
const make = (type: ReportType, extra: Partial<ReportOptions> = {}, from = sources) =>
  buildReport(from, { type, childId: "", range: ALL_TIME, sections: defaultSections(type), excludedMemories: [], compact: false, ...extra });
const tables = (report: ReportDoc, sheet: string) => report.blocks.filter((b): b is Extract<Block, { type: "table" }> => b.type === "table" && b.sheet.startsWith(sheet));
const everything = (report: ReportDoc) => JSON.stringify(report);

describe("periods", () => {
  it("builds each preset from its anchor", () => {
    const custom = { from: "2026-02-10", to: "2026-02-01" };
    expect(reportRange("week", "2026-06-17", "2026-06-15", custom)).toEqual({ from: "2026-06-15", to: "2026-06-21" });
    expect(reportRange("month", "2026-02-14", "2026-06-15", custom)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(reportRange("quarter", "2026-05-20", "2026-06-15", custom)).toEqual({ from: "2026-04-01", to: "2026-06-30" });
    expect(reportRange("3m", "2000-01-01", "2026-06-15", custom)).toEqual({ from: "2026-03-16", to: "2026-06-15" });
    expect(reportRange("year", "2025-09-09", "2026-06-15", custom)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(reportRange("custom", "", "2026-06-15", custom)).toEqual({ from: "2026-02-01", to: "2026-02-10" });
  });
});

describe("health and vaccination", () => {
  it("keeps children apart and never puts money in the clinical profile", () => {
    expect(SECTIONS.profile.map(s => s.key)).not.toContain("expenses");
    const report = make("profile");
    expect(report.blocks.filter(b => b.type === "heading" && b.level === 1).map(b => b.type === "heading" && [b.text, Boolean(b.newPage)])).toEqual([["Matcha", false], ["Mochi", true]]);
    expect(everything(report)).not.toContain("Tổng chi");
    expect(everything(report)).not.toContain("650000");
  });

  it("reports corrected age only when it applies and says when something is unknown", () => {
    const report = make("health", { childId: "a" });
    expect(everything(report)).toContain("Tuổi hiệu chỉnh");
    expect(everything(make("health", { childId: "b" }))).toContain("Chưa ghi nhận");
    expect(everything(make("health", { childId: "b" }))).not.toContain("Tuổi thực");
  });

  it("filters by date and measures change only between recorded values", () => {
    const report = make("health", { childId: "a", range: { from: "2026-01-01", to: "2026-12-31" } });
    const [growth] = tables(report, "Tăng trưởng");
    expect(growth.rows.map(r => [r[0], r[1], r[2], r[3], r[4]])).toEqual([["2026-02-01", 7, null, null, null], ["2026-05-01", 7.5, "+0,5", 66, null]]);
    // Height was measured once in the period, so only weight has a trend to draw.
    expect(report.blocks.filter(b => b.type === "chart")).toHaveLength(1);
  });

  it("never lists a planned dose with the given ones", () => {
    const report = make("vaccine", { childId: "a" });
    expect(tables(report, "Đã tiêm")[0].rows.map(r => r[0])).toEqual(["Vắc xin A"]);
    expect(tables(report, "Chưa tiêm")[0].rows.map(r => r[0])).toEqual(["Vắc xin B"]);
    const compact = make("vaccine", { childId: "a", compact: true, sections: ["done"] });
    expect(tables(compact, "Đã tiêm")[0].columns.map(c => c.label)).toEqual(["Vắc xin", "Mũi", "Ngày tiêm"]);
    expect(everything(compact)).not.toContain("Sốt nhẹ");
  });

  it("states that nothing was recorded instead of inventing values", () => {
    const report = make("annual", { childId: "b", range: { from: "2020-01-01", to: "2020-12-31" }, sections: ["growth", "vaccines"] });
    expect(report.blocks.filter(b => b.type === "table")).toHaveLength(0);
    expect(everything(report)).toContain("Không có dữ liệu trong kỳ này.");
  });
});

describe("expenses", () => {
  const rows = expenseRows(doc, "s", transactions, categories);
  const amounts = (report: ReportDoc, sheet: string) => Object.fromEntries(tables(report, sheet)[0].rows.map(r => [r[0], r[1]]));

  it("matches the Family Care and transaction totals, and shares add up", () => {
    const report = make("expense", { range: june });
    const total = amounts(report, "Tổng chi phí");
    expect(total["Tổng chi thực tế"]).toBe(summarize(rows, june).total);
    expect(total["Tổng chi thực tế"]).toBe(1_300_001);
    expect((total["Phân bổ cho Matcha"] as number) + (total["Phân bổ cho Mochi"] as number) + (total["Chi phí chung"] as number)).toBe(total["Tổng chi thực tế"]);
    expect(tables(report, "Giao dịch")[0].rows.reduce((sum, r) => sum + (r[5] as number), 0)).toBe(1_300_001);
    expect(tables(report, "Ngân sách")[0].rows[0].slice(1, 4)).toEqual([2_000_000, 1_300_001, 699_999]);
  });

  it("follows one child and keeps expected costs apart from actual ones", () => {
    const report = make("expense", { childId: "a", range: june });
    expect(amounts(report, "Tổng chi phí")["Tổng chi thực tế"]).toBe(summarize(rows, june, "a").total);
    expect(tables(report, "Chi phí dự kiến")[0].rows).toEqual([["2026-07-01", "Matcha", "Vắc xin B · 1", 650_000]]);
    expect(tables(report, "Giao dịch")[0].rows.map(r => r[5])).not.toContain(650_000);
  });

  it("reads only: the finance rows are unchanged", () => {
    const before = JSON.stringify([transactions, doc]);
    make("expense"); make("annual", { range: { from: "2026-01-01", to: "2026-12-31" }, sections: SECTIONS.annual.map(s => s.key) });
    expect(JSON.stringify([transactions, doc])).toBe(before);
  });
});

describe("meals", () => {
  it("lays out a week with the allergy note and no nutrition advice", () => {
    const report = make("meals", { range: reportRange("week", "2026-06-15", "2026-06-15", june) });
    const [week] = tables(report, "Thực đơn tuần");
    expect(week.columns).toHaveLength(8);
    expect(week.rows[0][1]).toContain("Dị ứng: Matcha: đậu phộng");
    expect(report.landscape).toBe(true);
    expect(everything(report)).not.toMatch(/calo/i);
  });
});

describe("files", () => {
  it("writes numbers and dates as values and text as text, never as formulas", async () => {
    const report = make("expense", { range: june });
    const sheets = reportSheets(report);
    expect(new Set(sheets.map(s => s.name.toLowerCase())).size).toBe(sheets.length);
    expect(sheets.every(s => s.name.length <= 31 && !/[[\]:*?/\\]/.test(s.name))).toBe(true);
    const bytes = new TextDecoder().decode(await buildXlsx(report).arrayBuffer());
    expect(bytes).toContain('s="2"><v>1300001</v>');
    expect(bytes).toContain(`s="3"><v>${excelDate("2026-06-05")}</v>`);
    expect(bytes).toContain('t="inlineStr"');
    expect(bytes).toContain("=HYPERLINK(&quot;http://x&quot;)");
    expect(bytes).not.toContain("<f>");
    expect(excelDate("2026-01-01")).toBe(46023);
  });

  it("writes a valid stored zip", async () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const zip = zipWriter();
    zip.add("Ghi chú.txt", "xin chào");
    const bytes = new Uint8Array(await zip.finish().arrayBuffer()), view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint32(view.getUint32(bytes.length - 6, true), true)).toBe(0x02014b50);
  });

  it("makes an A4 PDF with Vietnamese text and repeating table headers", async () => {
    const report = make("profile");
    const definition = pdfDefinition(report);
    expect([definition.pageSize, definition.pageOrientation]).toEqual(["A4", "portrait"]);
    expect(JSON.stringify(definition)).toContain('"headerRows":1');
    expect(wrappable("a".repeat(60))).toContain("\u200B");
    const bytes = new Uint8Array(await (await buildPdf(report)).arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(5_000);
  });

  it("escapes chart labels and formats cells", () => {
    expect(chartSvg({ type: "chart", kind: "line", title: "x", unit: "kg", points: [{ x: 1, label: "<script>", value: 3 }] })).not.toContain("<script>");
    expect([cellText(null, "money"), cellText("2026-06-05", "date"), cellText(7.5, "number")]).toEqual(["—", "05/06/2026", "7,5"]);
  });
});

describe("backup", () => {
  const store: Record<string, unknown> = {
    library: { children: [] }, expenses: { version: 1 }, "care-2026-01": { secret: "p2" }, "image-p1": { data: "data:image/jpeg;base64,AAAA" },
  };
  beforeEach(() => {
    vi.resetModules();
    vi.doMock("../familyCareStorage", () => ({
      listFamilyDocs: async (userId: string) => userId === "me" ? Object.keys(store) : [],
      readFamilyDoc: async (userId: string, name: string) => { if (userId !== "me") throw new Error("no"); return store[name]; },
    }));
  });

  it("exports this account's records only, leaving legacy and picture rows out of the JSON", async () => {
    const { buildBackup, validateBackup } = await import("./backup");
    const backup = validateBackup(JSON.parse(await (await buildBackup("me", false, "2026-06-15T00:00:00Z")).text()));
    expect(Object.keys(backup.documents).sort()).toEqual(["expenses", "library"]);
    expect(Object.keys(JSON.parse(await (await buildBackup("someone", false, "now")).text()).documents)).toEqual([]);
  });

  it("adds pictures with a manifest, can be cancelled and rejects other formats", async () => {
    const { buildBackup, backupPlan, validateBackup } = await import("./backup");
    expect((await backupPlan("me")).pictures).toEqual(["image-p1"]);
    const bytes = new TextDecoder().decode(await (await buildBackup("me", true, "now")).arrayBuffer());
    expect(bytes).toContain("thumbnails/p1.jpg");
    expect(bytes).toContain("manifest.json");
    const stopped = new AbortController(); stopped.abort();
    await expect(buildBackup("me", true, "now", undefined, stopped.signal)).rejects.toThrow();
    expect(() => validateBackup({ format: "other" })).toThrow();
    expect(() => validateBackup({ format: "myfinance-family-care-backup", version: 1, exportedAt: "x", documents: { "care-2026-01": {} } })).toThrow();
  });
});
