/** A copy of this account's Family Care records. Export only: nothing here writes or restores,
 * and no finance transaction, balance, session or key is part of it. */
import { listFamilyDocs, readFamilyDoc } from "../familyCareStorage";
import { zipWriter } from "./zip";

export const BACKUP_FORMAT = "myfinance-family-care-backup";
export const BACKUP_VERSION = 1;
const RECORDS = /^(library|meals-\d{4}|health-(growth|plans|vaccines|\d{4})|development|expenses)$/;
const PICTURES = /^(image|photo)-([A-Za-z0-9_-]{1,64})$/;
export type Backup = { format: typeof BACKUP_FORMAT; version: number; exportedAt: string; documents: Record<string, unknown>; files?: { doc: string; path: string }[] };

export function validateBackup(raw: unknown): Backup {
  const backup = raw as Backup;
  if (!backup || backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION || typeof backup.exportedAt !== "string" ||
      !backup.documents || typeof backup.documents !== "object" || !Object.keys(backup.documents).every(name => RECORDS.test(name))) {
    throw new Error("Tệp sao lưu không đúng định dạng hoặc phiên bản.");
  }
  return backup;
}

export async function backupPlan(userId: string) {
  const docs = await listFamilyDocs(userId);
  const records = docs.filter(d => RECORDS.test(d)).sort(), pictures = docs.filter(d => PICTURES.test(d)).sort();
  // Upper bound from the size limits of the two picture kinds; sizes are not queried.
  const bytes = pictures.reduce((sum, d) => sum + (d.startsWith("photo-") ? 300_000 : 45_000), 0);
  return { records, pictures, maxPictureBytes: bytes };
}

type Progress = (done: number, total: number) => void;
const stop = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException("Đã hủy.", "AbortError"); };

/** JSON of the records, or a ZIP that also holds the pictures, read one at a time. */
export async function buildBackup(userId: string, withPictures: boolean, exportedAt: string, progress?: Progress, signal?: AbortSignal): Promise<Blob> {
  const plan = await backupPlan(userId);
  const total = plan.records.length + (withPictures ? plan.pictures.length : 0);
  let done = 0;
  const documents: Record<string, unknown> = {};
  for (const name of plan.records) {
    stop(signal);
    documents[name] = await readFamilyDoc(userId, name);
    progress?.(++done, total);
  }
  const backup: Backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, documents };
  if (!withPictures) return new Blob([JSON.stringify(backup, null, 1)], { type: "application/json" });
  const zip = zipWriter();
  backup.files = [];
  for (const doc of plan.pictures) {
    stop(signal);
    const data = (await readFamilyDoc(userId, doc) as { data?: unknown } | null)?.data;
    const found = typeof data === "string" && data.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (found) {
      const [, kind, id] = [found[0], found[1], doc.match(PICTURES)![2]];
      const path = `${doc.startsWith("photo-") ? "photos" : "thumbnails"}/${id}.${kind === "jpeg" ? "jpg" : kind}`;
      zip.add(path, Uint8Array.from(atob(found[2]), c => c.charCodeAt(0)));
      backup.files.push({ doc, path });
    }
    progress?.(++done, total);
  }
  zip.add("manifest.json", JSON.stringify(backup, null, 1));
  return zip.finish();
}
