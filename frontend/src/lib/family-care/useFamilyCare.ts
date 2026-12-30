"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { monthOf, type CareEntry } from "./careLog";
import { healthKey, type HealthEntry } from "./healthLog";
import { yearOf, type Library, type MealEntry } from "./familyCare";
import { ConflictError, listHealthKeys, loadCare, loadHealth, loadImages, loadLibrary, loadMeals, saveCare, saveHealth, saveImage, saveLibrary, saveMeals, SetupError, type Stored } from "./familyCareStorage";

const message = (e: unknown) => e instanceof Error ? e.message : "Đã xảy ra lỗi. Vui lòng thử lại.";

type Source<K extends string | number, E> = {
  load: (userId: string, key: K) => Promise<Stored<{ version: 1; entries: E[] }>>;
  save: (userId: string, key: K, document: { version: 1; entries: E[] }, revision: number | null) => Promise<Stored<{ version: 1; entries: E[] }>>;
  keyOf: (entry: E) => K;
};
const MEALS: Source<number, MealEntry> = { load: loadMeals, save: saveMeals, keyOf: e => yearOf(e.date) };
const CARE: Source<string, CareEntry> = { load: loadCare, save: saveCare, keyOf: e => monthOf(e.at) };
const HEALTH: Source<string, HealthEntry> = { load: loadHealth, save: saveHealth, keyOf: healthKey };

type Run = (work: () => Promise<void>) => Promise<boolean>;

/** Entry documents split by period (meal years, care months), loaded on demand. */
function usePartitions<K extends string | number, E>(source: Source<K, E>, userId: string, keys: readonly K[], retry: number, fail: (e: unknown) => void, run: Run) {
  const [docs, setDocs] = useState<Record<string, Stored<{ version: 1; entries: E[] }>>>({});
  // Latest rows, so consecutive saves never reuse an old revision.
  const ref = useRef(docs);
  const requested = useRef(new Set<string>());
  const keep = useCallback((key: K, row: Stored<{ version: 1; entries: E[] }>) => {
    ref.current = { ...ref.current, [key]: row };
    setDocs(ref.current);
  }, []);

  /** Loads a period on demand, for changes that reach outside the visible range. */
  const read = useCallback(async (key: K) => {
    const cached = ref.current[String(key)];
    if (cached) return cached;
    const row = await source.load(userId, key);
    keep(key, row);
    return row;
  }, [source, userId, keep]);

  const wanted = [...new Set(keys)].sort().join(",");
  const numeric = typeof keys[0] === "number";
  useEffect(() => {
    for (const text of wanted.split(",").filter(Boolean)) {
      const key = (numeric ? Number(text) : text) as K;
      const request = `${text}:${retry}`;
      if (ref.current[String(key)] || requested.current.has(request)) continue;
      requested.current.add(request);
      source.load(userId, key).then(row => keep(key, row)).catch(fail);
    }
  }, [source, userId, wanted, numeric, retry, keep, fail]);

  /** Applies `change` to the entries of the given periods and saves those that differ.
   * Destinations are saved before sources, so a failure can duplicate but never lose an entry. */
  const update = useCallback((involved: readonly K[], change: (entries: E[]) => E[]) => run(async () => {
    const unique = [...new Set(involved)];
    const rows = new Map<K, Stored<{ version: 1; entries: E[] }>>();
    for (const key of unique) rows.set(key, await read(key));
    const before = unique.flatMap(key => rows.get(key)!.document.entries);
    const after = change(before);
    const changed = unique.map(key => {
      const entries = after.filter(e => source.keyOf(e) === key);
      return { key, entries, grew: entries.filter(e => !before.includes(e)).length };
    }).filter(({ key, entries }) => JSON.stringify(entries) !== JSON.stringify(rows.get(key)!.document.entries))
      .sort((a, b) => b.grew - a.grew);
    for (const { key, entries } of changed) {
      try { keep(key, await source.save(userId, key, { version: 1, entries }, rows.get(key)!.revision)); }
      catch (e) {
        if (e instanceof ConflictError) keep(key, await source.load(userId, key));
        throw e;
      }
    }
  }), [source, userId, run, read, keep]);

  const clear = useCallback(() => { requested.current.clear(); ref.current = {}; setDocs({}); }, []);
  return { docs, read, update, clear };
}

/** One account's family data. Mount with `key={userId}` so nothing crosses accounts. */
export function useFamilyCare(userId: string, years: readonly number[], months: readonly string[]) {
  const [library, setLibrary] = useState<Stored<Library> | null>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notReady, setNotReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const libraryRef = useRef(library);
  const busy = useRef(false);
  const requestedImages = useRef(new Set<string>());

  const keepLibrary = useCallback((row: Stored<Library>) => { libraryRef.current = row; setLibrary(row); }, []);
  const fail = useCallback((e: unknown) => {
    if (e instanceof SetupError) setNotReady(true);
    setLoadError(message(e));
  }, []);
  /** One save at a time: a second tap while saving does nothing. */
  const run = useCallback<Run>(async work => {
    if (busy.current) return false;
    busy.current = true; setSaving(true); setError(null);
    try { await work(); return true; }
    catch (e) { setError(message(e)); return false; }
    finally { busy.current = false; setSaving(false); }
  }, []);

  useEffect(() => { loadLibrary(userId).then(keepLibrary).catch(fail); }, [userId, retry, keepLibrary, fail]);
  const meals = usePartitions(MEALS, userId, years, retry, fail, run);
  const care = usePartitions(CARE, userId, months, retry, fail, run);
  // Health history is loaded whole: whichever documents exist, plus the ones a new record goes to.
  const [healthKeys, setHealthKeys] = useState<string[] | null>(null);
  useEffect(() => { listHealthKeys(userId).then(setHealthKeys).catch(fail); }, [userId, retry, fail]);
  const wantedHealth = healthKeys ? [...new Set([...healthKeys, "growth", "plans", String(new Date().getFullYear())])] : [];
  const health = usePartitions(HEALTH, userId, wantedHealth, retry, fail, run);

  const photoKey = library ? [...library.document.children, ...library.document.foods].map(i => i.photoId).filter(Boolean).join(",") : "";
  useEffect(() => {
    const missing = photoKey.split(",").filter(id => id && !requestedImages.current.has(id));
    if (!missing.length) return;
    for (const id of missing) requestedImages.current.add(id);
    loadImages(userId, missing).then(found => setImages(prev => ({ ...prev, ...found }))).catch(() => undefined);
  }, [userId, photoKey]);

  const updateLibrary = useCallback((change: (current: Library) => Library) => run(async () => {
    const row = libraryRef.current;
    if (!row) throw new Error("Dữ liệu chưa tải xong.");
    try { keepLibrary(await saveLibrary(userId, change(row.document), row.revision)); }
    catch (e) {
      if (e instanceof ConflictError) keepLibrary(await loadLibrary(userId));
      throw e;
    }
  }), [userId, run, keepLibrary]);

  const addImage = useCallback(async (data: string) => {
    const id = crypto.randomUUID();
    await saveImage(userId, id, data);
    requestedImages.current.add(id);
    setImages(prev => ({ ...prev, [id]: data }));
    return id;
  }, [userId]);

  function reload() {
    requestedImages.current.clear();
    meals.clear(); care.clear(); health.clear(); setHealthKeys(null);
    libraryRef.current = null; setLibrary(null);
    setLoadError(null); setNotReady(false); setError(null);
    setRetry(n => n + 1);
  }

  return {
    library: library?.document ?? null, meals: meals.docs, care: care.docs, health: health.docs, images,
    healthLoaded: Boolean(healthKeys) && wantedHealth.every(key => health.docs[key]), loadError, notReady, error, saving,
    clearError: () => setError(null), updateLibrary, updateEntries: meals.update, readYear: meals.read, updateCare: care.update, updateHealth: health.update, addImage, reload,
  };
}
export type FamilyCareData = ReturnType<typeof useFamilyCare>;
