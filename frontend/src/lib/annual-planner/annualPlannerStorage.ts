import { supabase } from "@/src/lib/supabase";
import { defaultAnnualPlan, validateAnnualPlan, validYear, type AnnualPlan } from "./annualPlanner";

const LOCAL_UI_MODE = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";
export type StoredAnnualPlan = { document: AnnualPlan; revision: number | null };
const TABLE = "annual_plans";
const conflict = "Kế hoạch đã thay đổi trên thiết bị khác. Hãy tải lại trước khi sửa tiếp.";
const key = (userId: string, year: number) => `myfinance:annual-plan:demo:${userId}:${year}`;
function parseRow(row: { document: unknown; revision: number }, year: number): StoredAnnualPlan {
  if (!Number.isSafeInteger(row.revision) || row.revision < 1) throw new Error("Phiên bản kế hoạch không hợp lệ.");
  return { document: validateAnnualPlan(row.document, year), revision: row.revision };
}
async function verifyOwner(userId: string, year: number) {
  if (!validYear(year)) throw new Error("Năm không hợp lệ.");
  if (LOCAL_UI_MODE) return;
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== userId) throw new Error("Phiên đăng nhập đã thay đổi.");
}
export async function loadAnnualPlan(userId: string, year: number): Promise<StoredAnnualPlan> {
  await verifyOwner(userId, year);
  if (LOCAL_UI_MODE) {
    const raw = localStorage.getItem(key(userId, year));
    return raw ? parseRow(JSON.parse(raw), year) : { document: defaultAnnualPlan(), revision: null };
  }
  const { data, error } = await supabase.from(TABLE).select("document,revision").eq("user_id", userId).eq("year", year).maybeSingle();
  await verifyOwner(userId, year);
  if (error) throw new Error("Không tải được kế hoạch. Kiểm tra kết nối hoặc migration Annual Planner.");
  return data ? parseRow(data, year) : { document: defaultAnnualPlan(), revision: null };
}
export async function saveAnnualPlan(userId: string, year: number, document: AnnualPlan, revision: number | null): Promise<StoredAnnualPlan> {
  validateAnnualPlan(document, year);
  await verifyOwner(userId, year);
  const nextRevision = (revision ?? 0) + 1;
  if (LOCAL_UI_MODE) {
    const raw = localStorage.getItem(key(userId, year));
    if ((raw ? parseRow(JSON.parse(raw), year).revision : null) !== revision) throw new Error(conflict);
    const row = { document, revision: nextRevision };
    localStorage.setItem(key(userId, year), JSON.stringify(row));
    return row;
  }
  const query = revision === null
    ? supabase.from(TABLE).insert({ user_id: userId, year, document, revision: nextRevision })
    : supabase.from(TABLE).update({ document, revision: nextRevision }).eq("user_id", userId).eq("year", year).eq("revision", revision);
  const { data, error } = await query.select("document,revision").maybeSingle();
  await verifyOwner(userId, year);
  if (error?.code === "23505" || (!error && !data)) throw new Error(conflict);
  if (error || !data) throw new Error("Không lưu được kế hoạch. Thử lại sau khi kiểm tra kết nối.");
  return parseRow(data, year);
}
