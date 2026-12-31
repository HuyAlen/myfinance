"use client";

import { useEffect, useRef, useState } from "react";
import { DatabaseBackup, Share2 } from "lucide-react";
import { SaveError } from "@/src/components/ui/SaveError";
import { backupPlan, buildBackup } from "@/src/lib/family-care/report/backup";
import { canShare, download, share } from "@/src/lib/family-care/report/deliver";
import { FamilyModal, PRIMARY, SECONDARY } from "./shared";

const megabytes = (bytes: number) => `${Math.max(0.1, bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;

export default function BackupDialog({ userId, today, onClose }: { userId: string; today: string; onClose: () => void }) {
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof backupPlan>> | null>(null);
  const [withPictures, setWithPictures] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    backupPlan(userId).then(found => { if (active) { setPlan(found); setError(null); } })
      .catch(() => { if (active) setError("Không đọc được dữ liệu để sao lưu. Kiểm tra kết nối rồi thử lại."); });
    return () => { active = false; };
  }, [userId, attempt]);
  // Closing the dialog stops a backup still being collected.
  useEffect(() => () => controller.current?.abort(), []);

  async function start() {
    if (controller.current) return;
    const own = controller.current = new AbortController();
    setError(null); setFile(null); setProgress({ done: 0, total: 1 });
    try {
      const blob = await buildBackup(userId, withPictures, new Date().toISOString(), (done, total) => setProgress({ done, total }), own.signal);
      const name = `family-care-backup_${today}.${withPictures ? "zip" : "json"}`;
      const made = new File([blob], name, { type: blob.type });
      setFile(made);
      download(made, name);
    } catch (e) {
      if ((e as { name?: string }).name !== "AbortError") setError("Sao lưu chưa hoàn tất. Hãy thử lại.");
    } finally {
      controller.current = null; setProgress(null);
    }
  }

  return <FamilyModal title="Sao lưu dữ liệu gia đình" icon={<DatabaseBackup size={18} />} onClose={onClose}>
    <div className="grid gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-backup>
      <p className="text-sm text-slate-700">Gồm hồ sơ bé, món ăn, thực đơn, sức khỏe, tiêm chủng, cột mốc, kỷ niệm và phân bổ chi phí của tài khoản này. Không gồm giao dịch, số dư ví hay mật khẩu.</p>
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-sm text-amber-800">Tệp chứa thông tin sức khỏe của con. Hãy cất ở nơi chỉ bạn mở được. Hiện chỉ hỗ trợ xuất, chưa khôi phục từ tệp.</p>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700">
        <input type="checkbox" className="size-5" checked={withPictures} disabled={Boolean(progress) || !plan?.pictures.length} onChange={e => { setWithPictures(e.target.checked); setFile(null); }} />
        Kèm ảnh (ZIP){plan && ` · ${plan.pictures.length} tệp ảnh${plan.pictures.length ? `, tối đa khoảng ${megabytes(plan.maxPictureBytes)}` : ""}`}
      </label>
      <SaveError message={error} />
      {!plan && error && <button type="button" className={SECONDARY} onClick={() => setAttempt(n => n + 1)}>Thử lại</button>}
      {progress && <div role="status" className="grid gap-1 text-sm text-blue-700">
        <progress className="h-2 w-full" value={progress.done} max={progress.total || 1} />Đang đọc {progress.done}/{progress.total}
      </div>}
      {file && <p role="status" className="break-words text-sm text-slate-600">Đã tạo {file.name} ({megabytes(file.size)}).</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {progress && <button type="button" className={SECONDARY} onClick={() => controller.current?.abort()}>Hủy</button>}
        {file && canShare(file) && <button type="button" className={SECONDARY} onClick={() => void share(file).catch(() => setError("Không chia sẻ được."))}><Share2 size={16} />Chia sẻ</button>}
        <button type="button" className={PRIMARY} disabled={!plan || Boolean(progress)} onClick={() => void start()}>{file ? "Xuất lại" : "Xuất bản sao lưu"}</button>
      </div>
    </div>
  </FamilyModal>;
}
