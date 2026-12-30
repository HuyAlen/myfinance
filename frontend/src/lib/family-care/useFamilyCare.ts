"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { yearOf, type Library, type MealEntry, type MealYear } from "./familyCare";
import { ConflictError, loadImages, loadLibrary, loadMeals, saveImage, saveLibrary, saveMeals, SetupError, type Stored } from "./familyCareStorage";

const message = (e: unknown) => e instanceof Error ? e.message : "Đã xảy ra lỗi. Vui lòng thử lại.";

/** One account's family data. Mount with `key={userId}` so nothing crosses accounts. */
export function useFamilyCare(userId: string, years: readonly number[]) {
  const [library, setLibrary] = useState<Stored<Library> | null>(null);
  const [meals, setMeals] = useState<Record<number, Stored<MealYear>>>({});
  const [images, setImages] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notReady, setNotReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  // Latest rows, so consecutive saves never reuse an old revision.
  const libraryRef = useRef(library);
  const mealsRef = useRef(meals);
  const busy = useRef(false);
  const requested = useRef(new Set<string>());

  const keepLibrary = useCallback((row: Stored<Library>) => { libraryRef.current = row; setLibrary(row); }, []);
  const keepMeals = useCallback((year: number, row: Stored<MealYear>) => {
    mealsRef.current = { ...mealsRef.current, [year]: row };
    setMeals(mealsRef.current);
  }, []);
  const fail = useCallback((e: unknown) => {
    if (e instanceof SetupError) setNotReady(true);
    setLoadError(message(e));
  }, []);

  useEffect(() => { loadLibrary(userId).then(keepLibrary).catch(fail); }, [userId, retry, keepLibrary, fail]);

  const yearKey = [...new Set(years)].sort().join(",");
  useEffect(() => {
    for (const year of yearKey.split(",").map(Number)) {
      const request = `${year}:${retry}`;
      if (mealsRef.current[year] || requested.current.has(request)) continue;
      requested.current.add(request);
      loadMeals(userId, year).then(row => keepMeals(year, row)).catch(fail);
    }
  }, [userId, yearKey, retry, keepMeals, fail]);

  const photoKey = library ? [...library.document.children, ...library.document.foods].map(i => i.photoId).filter(Boolean).join(",") : "";
  useEffect(() => {
    const missing = photoKey.split(",").filter(id => id && !requested.current.has("image:" + id));
    if (!missing.length) return;
    for (const id of missing) requested.current.add("image:" + id);
    loadImages(userId, missing).then(found => setImages(prev => ({ ...prev, ...found }))).catch(() => undefined);
  }, [userId, photoKey]);

  const run = useCallback(async (work: () => Promise<void>) => {
    if (busy.current) return false;
    busy.current = true; setSaving(true); setError(null);
    try { await work(); return true; }
    catch (e) { setError(message(e)); return false; }
    finally { busy.current = false; setSaving(false); }
  }, []);

  const updateLibrary = useCallback((change: (current: Library) => Library) => run(async () => {
    const row = libraryRef.current;
    if (!row) throw new Error("Dữ liệu chưa tải xong.");
    try { keepLibrary(await saveLibrary(userId, change(row.document), row.revision)); }
    catch (e) {
      if (e instanceof ConflictError) keepLibrary(await loadLibrary(userId));
      throw e;
    }
  }), [userId, run, keepLibrary]);

  /** Loads a year on demand, for copies that reach outside the visible range. */
  const readYear = useCallback(async (year: number) => {
    const cached = mealsRef.current[year];
    if (cached) return cached;
    const row = await loadMeals(userId, year);
    keepMeals(year, row);
    return row;
  }, [userId, keepMeals]);

  /** Applies `change` to the entries of the given years and saves the years that differ.
   * Destinations are saved before sources, so a failure can duplicate but never lose a meal. */
  const updateEntries = useCallback((involved: readonly number[], change: (entries: MealEntry[]) => MealEntry[]) => run(async () => {
    const unique = [...new Set(involved)];
    const rows = new Map<number, Stored<MealYear>>();
    for (const year of unique) rows.set(year, await readYear(year));
    const before = unique.flatMap(year => rows.get(year)!.document.entries);
    const after = change(before);
    const changed = unique.map(year => {
      const entries = after.filter(e => yearOf(e.date) === year);
      return { year, entries, grew: entries.filter(e => !before.includes(e)).length };
    }).filter(({ year, entries }) => JSON.stringify(entries) !== JSON.stringify(rows.get(year)!.document.entries))
      .sort((a, b) => b.grew - a.grew);
    for (const { year, entries } of changed) {
      try { keepMeals(year, await saveMeals(userId, year, { version: 1, entries }, rows.get(year)!.revision)); }
      catch (e) {
        if (e instanceof ConflictError) keepMeals(year, await loadMeals(userId, year));
        throw e;
      }
    }
  }), [userId, run, readYear, keepMeals]);

  const addImage = useCallback(async (data: string) => {
    const id = crypto.randomUUID();
    await saveImage(userId, id, data);
    requested.current.add("image:" + id);
    setImages(prev => ({ ...prev, [id]: data }));
    return id;
  }, [userId]);

  function reload() {
    requested.current.clear();
    mealsRef.current = {}; setMeals({});
    libraryRef.current = null; setLibrary(null);
    setLoadError(null); setNotReady(false); setError(null);
    setRetry(n => n + 1);
  }

  return {
    library: library?.document ?? null, meals, images, loadError, notReady, error, saving,
    clearError: () => setError(null), updateLibrary, updateEntries, readYear, addImage, reload,
  };
}
export type FamilyCareData = ReturnType<typeof useFamilyCare>;
