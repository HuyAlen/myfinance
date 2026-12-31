import { supabase } from "@/src/lib/supabase";
import { emptyDevelopment, validateDevelopment, type DevelopmentDoc } from "./development";
import { PHOTO_LIMIT } from "./photo";
import { emptyExpenses, validateExpenses, type ExpenseDoc } from "./expenses";
import { emptyHealth, isHealthKey, validateHealth, type HealthDoc } from "./healthLog";
import { emptyLibrary, emptyMeals, isId, LIMITS, validateLibrary, validateMeals, type Library, type MealYear } from "./familyCare";

const LOCAL_UI_MODE = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";
const TABLE = "family_care_documents";
export type Stored<T> = { document: T; revision: number | null };
export class ConflictError extends Error {
  constructor() { super("Dữ liệu đã thay đổi trên thiết bị khác. Đã tải lại bản mới nhất, hãy lưu lại lần nữa."); }
}
/** The table has not been created on this server yet. */
export class SetupError extends Error {
  constructor(message = "Chức năng Chăm sóc con cái chưa được kích hoạt trên máy chủ.") { super(message); }
}
const missingTable = (code?: string) => code === "42P01" || code === "PGRST205";
const demoKey = (userId: string, doc: string) => `myfinance:family-care:demo:${userId}:${doc}`;

async function verifyOwner(userId: string) {
  if (LOCAL_UI_MODE) return;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== userId) throw new Error("Phiên đăng nhập đã thay đổi.");
}

async function loadDoc<T>(userId: string, doc: string, empty: () => T, parse: (raw: unknown) => T): Promise<Stored<T>> {
  await verifyOwner(userId);
  let row: { document: unknown; revision: number } | null;
  if (LOCAL_UI_MODE) {
    const raw = localStorage.getItem(demoKey(userId, doc));
    row = raw ? JSON.parse(raw) : null;
  } else {
    const { data, error } = await supabase.from(TABLE).select("document,revision").eq("user_id", userId).eq("doc", doc).maybeSingle();
    await verifyOwner(userId);
    if (missingTable(error?.code)) throw new SetupError();
    if (error) throw new Error("Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.");
    row = data;
  }
  return row ? { document: parse(row.document), revision: row.revision } : { document: empty(), revision: null };
}

/** Compare-and-swap on `revision`, so a second device cannot be overwritten. */
async function saveDoc<T>(userId: string, doc: string, document: T, revision: number | null): Promise<Stored<T>> {
  await verifyOwner(userId);
  const next = (revision ?? 0) + 1;
  if (LOCAL_UI_MODE) {
    const raw = localStorage.getItem(demoKey(userId, doc));
    if ((raw ? (JSON.parse(raw) as { revision: number }).revision : null) !== revision) throw new ConflictError();
    localStorage.setItem(demoKey(userId, doc), JSON.stringify({ document, revision: next }));
    return { document, revision: next };
  }
  const query = revision === null
    ? supabase.from(TABLE).insert({ user_id: userId, doc, document, revision: next })
    : supabase.from(TABLE).update({ document, revision: next }).eq("user_id", userId).eq("doc", doc).eq("revision", revision);
  const { data, error } = await query.select("revision").maybeSingle();
  await verifyOwner(userId);
  if (missingTable(error?.code)) throw new SetupError();
  if (error?.code === "23514" && (doc === "development" || doc.startsWith("photo-"))) throw new SetupError("Máy chủ từ chối lưu: chưa chạy migration Family Care P5, hoặc dữ liệu vượt giới hạn.");
  if (error?.code === "23514" && doc === "health-vaccines") throw new SetupError("Máy chủ chưa nhận được sổ tiêm chủng. Cần chạy migration Family Care P4.");
  if (error?.code === "23514" && doc.startsWith("health-")) throw new SetupError("Máy chủ chưa nhận được hồ sơ sức khỏe. Cần chạy migration Family Care P3.");
  if (error?.code === "23514" && doc === "expenses") throw new SetupError("Máy chủ chưa nhận được sổ liên kết chi phí. Cần chạy migration Family Care P6.");
  if (error?.code === "23505" || (!error && !data)) throw new ConflictError();
  if (error || !data) throw new Error("Không lưu được. Kiểm tra kết nối rồi thử lại.");
  return { document, revision: data.revision };
}

export const loadLibrary = (userId: string) => loadDoc<Library>(userId, "library", emptyLibrary, validateLibrary);
export const saveLibrary = async (userId: string, document: Library, revision: number | null) =>
  saveDoc(userId, "library", validateLibrary(document), revision);
export const loadMeals = (userId: string, year: number) =>
  loadDoc<MealYear>(userId, `meals-${year}`, emptyMeals, raw => validateMeals(raw, year));
export const saveMeals = async (userId: string, year: number, document: MealYear, revision: number | null) =>
  saveDoc(userId, `meals-${year}`, validateMeals(document, year), revision);

export const loadHealth = (userId: string, key: string) =>
  loadDoc<HealthDoc>(userId, `health-${key}`, emptyHealth, raw => validateHealth(raw, key));
export const saveHealth = async (userId: string, key: string, document: HealthDoc, revision: number | null) =>
  saveDoc(userId, `health-${key}`, validateHealth(document, key), revision);

/** Which health documents exist, so the whole history can be loaded. */
export async function listHealthKeys(userId: string): Promise<string[]> {
  await verifyOwner(userId);
  let docs: string[];
  if (LOCAL_UI_MODE) {
    const prefix = demoKey(userId, "health-");
    docs = Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => "health-" + key.slice(prefix.length));
  } else {
    const { data, error } = await supabase.from(TABLE).select("doc").eq("user_id", userId).like("doc", "health-%");
    await verifyOwner(userId);
    if (missingTable(error?.code)) throw new SetupError();
    if (error) throw new Error("Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.");
    docs = (data ?? []).map(row => row.doc as string);
  }
  return docs.map(doc => doc.slice("health-".length)).filter(isHealthKey);
}

/** Only what can raise a reminder: children, vaccinations and recent visits with follow-up dates. */
export async function loadReminderSources(userId: string, year: number) {
  const [library, ...documents] = await Promise.all([loadLibrary(userId), ...["vaccines", String(year - 1), String(year)].map(key => loadHealth(userId, key))]);
  return {
    children: library.document.children,
    entries: documents.flatMap(row => row.document.entries).filter(e => e.kind === "vaccine" || e.kind === "visit"),
  };
}

export const loadDevelopment = (userId: string) => loadDoc<DevelopmentDoc>(userId, "development", emptyDevelopment, validateDevelopment);
export const saveDevelopment = async (userId: string, document: DevelopmentDoc, revision: number | null) =>
  saveDoc(userId, "development", validateDevelopment(document), revision);

export const loadExpenses = (userId: string) => loadDoc<ExpenseDoc>(userId, "expenses", emptyExpenses, validateExpenses);
export const saveExpenses = async (userId: string, document: ExpenseDoc, revision: number | null) =>
  saveDoc(userId, "expenses", validateExpenses(document), revision);

/** Thumbnails are their own rows so the library stays small. Never a public URL. */
const isPicture = (data: unknown, limit: number): data is string =>
  typeof data === "string" && data.length <= limit && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data);

export async function loadImages(userId: string, ids: readonly string[]): Promise<Record<string, string>> {
  const docs = ids.filter(isId).map(id => `image-${id}`);
  if (!docs.length) return {};
  await verifyOwner(userId);
  let rows: { doc: string; document: unknown }[];
  if (LOCAL_UI_MODE) {
    rows = docs.flatMap(doc => {
      const raw = localStorage.getItem(demoKey(userId, doc));
      return raw ? [{ doc, document: (JSON.parse(raw) as { document: unknown }).document }] : [];
    });
  } else {
    const { data, error } = await supabase.from(TABLE).select("doc,document").eq("user_id", userId).in("doc", docs);
    await verifyOwner(userId);
    if (error) return {}; // a missing picture only shows the placeholder
    rows = data ?? [];
  }
  return Object.fromEntries(rows.flatMap(row => {
    const data = (row.document as { data?: unknown } | null)?.data;
    return isPicture(data, LIMITS.image) ? [[row.doc.slice("image-".length), data]] : [];
  }));
}
async function savePicture(userId: string, doc: string, id: string, data: string, limit: number) {
  if (!isId(id) || !isPicture(data, limit)) throw new Error("Ảnh không hợp lệ hoặc quá lớn.");
  // An id is used for one picture only, so "already there" means an earlier try got through.
  await saveDoc(userId, doc, { version: 1, data }, null).catch(e => { if (!(e instanceof ConflictError)) throw e; });
}
export const saveImage = (userId: string, id: string, data: string) => savePicture(userId, `image-${id}`, id, data, LIMITS.image);
export const savePhoto = (userId: string, id: string, data: string) => savePicture(userId, `photo-${id}`, id, data, PHOTO_LIMIT);
export async function loadPhoto(userId: string, id: string): Promise<string | null> {
  if (!isId(id)) return null;
  const row = await loadDoc<{ data?: unknown }>(userId, `photo-${id}`, () => ({}), raw => raw as { data?: unknown });
  return isPicture(row.document.data, PHOTO_LIMIT) ? row.document.data : null;
}
/** Removes both sizes. Call only for pictures no record shows any more. */
export async function deletePictures(userId: string, ids: readonly string[]) {
  const docs = ids.filter(isId).flatMap(id => [`image-${id}`, `photo-${id}`]);
  if (!docs.length) return;
  await verifyOwner(userId);
  if (LOCAL_UI_MODE) { for (const doc of docs) localStorage.removeItem(demoKey(userId, doc)); return; }
  const { error } = await supabase.from(TABLE).delete().eq("user_id", userId).in("doc", docs);
  if (error) throw new Error("Chưa xóa được ảnh không còn dùng.");
}

/** Names of every record this account owns, for backup. */
export async function listFamilyDocs(userId: string): Promise<string[]> {
  await verifyOwner(userId);
  if (LOCAL_UI_MODE) {
    const prefix = demoKey(userId, "");
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length));
  }
  const names: string[] = [];
  // Read in pages: the server caps one response.
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(TABLE).select("doc").eq("user_id", userId).order("doc").range(from, from + 999);
    await verifyOwner(userId);
    if (missingTable(error?.code)) throw new SetupError();
    if (error) throw new Error("Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.");
    names.push(...(data ?? []).map(row => row.doc as string));
    if ((data?.length ?? 0) < 1000) return names;
  }
}
/** One stored document exactly as saved. */
export const readFamilyDoc = async (userId: string, doc: string) =>
  (await loadDoc<unknown>(userId, doc, () => null, raw => raw)).document;
