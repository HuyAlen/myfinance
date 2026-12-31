import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const db = vi.hoisted(() => ({ session: "user-a", result: { data: null as unknown, error: null as { code?: string } | null }, filters: [] as [string, unknown][] }));
vi.mock("@/src/lib/supabase", () => {
  const query: Record<string, unknown> = {};
  for (const name of ["select", "insert", "update"]) query[name] = () => query;
  query.eq = (column: string, value: unknown) => { db.filters.push([column, value]); return query; };
  query.maybeSingle = async () => db.result;
  return { supabase: { from: () => query, auth: { getSession: async () => ({ data: { session: { user: { id: db.session } } }, error: null }) } } };
});

import { ConflictError, loadHealth, loadLibrary, loadMeals, saveHealth, saveImage, saveLibrary, SetupError, saveDevelopment, savePhoto } from "./familyCareStorage";
import { emptyLibrary } from "./familyCare";

beforeEach(() => { db.session = "user-a"; db.result = { data: null, error: null }; db.filters = []; });

describe("family care storage", () => {
  it("returns an empty document before the first save, filtered by owner", async () => {
    expect(await loadLibrary("user-a")).toEqual({ document: emptyLibrary(), revision: null });
    expect(db.filters).toEqual([["user_id", "user-a"], ["doc", "library"]]);
    expect((await loadMeals("user-a", 2027)).document.entries).toEqual([]);
  });
  it("refuses another account's id", async () => {
    await expect(loadLibrary("user-b")).rejects.toThrow("Phiên đăng nhập");
    await expect(saveLibrary("user-b", emptyLibrary(), 1)).rejects.toThrow("Phiên đăng nhập");
  });
  it("reports a stale revision as a conflict and a missing table as not set up", async () => {
    await expect(saveLibrary("user-a", emptyLibrary(), 3)).rejects.toBeInstanceOf(ConflictError);
    expect(db.filters).toContainEqual(["revision", 3]);
    db.result = { data: null, error: { code: "PGRST205" } };
    await expect(loadLibrary("user-a")).rejects.toBeInstanceOf(SetupError);
  });
  it("reads health documents and says when the P3 migration is missing", async () => {
    expect((await loadHealth("user-a", "growth")).document.entries).toEqual([]);
    expect(db.filters).toContainEqual(["doc", "health-growth"]);
    db.result = { data: null, error: { code: "23514" } };
    await expect(saveHealth("user-a", "plans", { version: 1, entries: [] }, null)).rejects.toThrow("migration Family Care P3");
  });
  it("says when the P4 migration is missing", async () => {
    db.result = { data: null, error: { code: "23514" } };
    await expect(saveHealth("user-a", "vaccines", { version: 1, entries: [] }, null)).rejects.toThrow("migration Family Care P4");
  });
  it("says when the P5 migration is missing", async () => {
    db.result = { data: null, error: { code: "23514" } };
    await expect(saveDevelopment("user-a", { version: 1, entries: [] }, null)).rejects.toThrow("migration Family Care P5");
  });
  it("treats a picture that is already stored as saved, so a retry goes through", async () => {
    db.result = { data: null, error: { code: "23505" } };
    await expect(savePhoto("user-a", "abc", "data:image/jpeg;base64,AAAA")).resolves.toBeUndefined();
    await expect(savePhoto("user-a", "abc", "https://example.com/x.jpg")).rejects.toThrow("không hợp lệ");
  });
  it("accepts only small embedded images", async () => {
    await expect(saveImage("user-a", "a", "https://example.com/x.jpg")).rejects.toThrow();
    await expect(saveImage("user-a", "a", "data:image/svg+xml;base64,AAAA")).rejects.toThrow();
    await expect(saveImage("user-a", "a", "data:image/jpeg;base64," + "A".repeat(70_000))).rejects.toThrow();
  });
});

describe("family care schema contract", () => {
  const sql = readFileSync("supabase/family-care-p0.sql", "utf8");
  it("is owner-only for every operation and adds nothing to existing tables", () => {
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("REVOKE ALL ON TABLE public.family_care_documents FROM PUBLIC, anon, authenticated");
    for (const action of ["SELECT", "INSERT", "UPDATE", "DELETE"]) expect(sql).toContain(`FOR ${action} TO authenticated`);
    expect(sql.match(/user_id = \(SELECT auth\.uid\(\)\)/g)).toHaveLength(5);
    expect(sql).not.toMatch(/ALTER TABLE public\.(?!family_care_documents)|DROP TABLE|DELETE FROM|TRUNCATE/);
  });
});
