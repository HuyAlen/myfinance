"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { captureFinanceReadScope, isFinanceReadScopeCurrent, type FinanceReadScope } from "@/src/services/finance/scopedSavingsReads";
import { getTransactionRules } from "@/src/services/finance/transactionRulesStorage";
import { appendImportReceipt, readImportReceipts, type DeviceLedgerScope } from "@/src/lib/finance/deviceLedgerJournal";
import { convertBankStatement, createImportTransactionId, flagImportReview, type StatementMapping, type StatementProfile } from "@/src/lib/transactions/bankStatementImport";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import type { Category, Wallet } from "@/src/types/finance";
import type { TransactionRule } from "@/src/lib/transactions/transactionRules";
import {
  buildTransactionCsvImportPreviewWithRules,
  buildTransactionCsvFingerprint,
  TRANSACTION_CSV_IMPORT_MAX_ROWS,
  type TransactionCsvImportPreview,
} from "@/src/lib/transactions/transactionCsvImport";
import {
  addTransaction,
  getTransactions,
  getWallets,
  getCategories,
} from "@/src/services/finance/financeStorage";
import { formatVND } from "@/src/services/finance/financeCalculations";

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

type ImportRunResult = {
  importedCount: number;
  duplicateCount: number;
  failures: Array<{ rowNumber: number; error: string }>;
  unprocessedCount: number;
};

export default function TransactionCsvImportModal({
  wallets,
  categories,
  rules,
  onClose,
  onImported,
}: {
  wallets: Wallet[];
  categories: Category[];
  rules: TransactionRule[];
  onClose: () => void;
  onImported: (result: ImportRunResult) => Promise<void> | void;
}) {
  const {user}=useAuth();
  const {financeOwnerUserId,context,role,loading}=useHousehold();
  const scope:DeviceLedgerScope|null=user&&financeOwnerUserId&&context?.activeHouseholdId&&!loading
    ? {actorId:user.id,ownerId:financeOwnerUserId,workspaceId:context.activeHouseholdId}:null;
  const scopeKey=scope?JSON.stringify(scope):"";
  const currentScopeKey=useRef(scopeKey);
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{currentScopeKey.current=scopeKey;},[scopeKey]);
  const busy=useRef(false);
  const previewSource=useRef<{text:string;scope:FinanceReadScope;key:string;profile:StatementProfile}|null>(null);
  const [mapping,setMapping]=useState<StatementMapping>({profile:"myfinance",walletId:"",incomeCategoryId:"",expenseCategoryId:""});
  const [showAll,setShowAll]=useState(false);
  const [historyVersion,setHistoryVersion]=useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<TransactionCsvImportPreview | null>(
    null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [processedCount, setProcessedCount] = useState(0);
  const [runResult, setRunResult] = useState<ImportRunResult | null>(null);

  const canImport = Boolean(
    scope && role !== "viewer" && previewSource.current?.key === scopeKey &&
    preview &&
      !preview.fatalError &&
      preview.readyCount > 0 &&
      preview.errorCount === 0 &&
      !isReading &&
      !isImporting &&
      !runResult,
  );

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file || busy.current || !scope || role==="viewer") return;

    previewSource.current=null;
    setShowAll(false);
    setFileName(file.name);
    setPreview(null);
    setLoadError(null);
    setRunResult(null);
    setProcessedCount(0);

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setLoadError("File CSV vượt quá 2 MB. Hãy chia thành file nhỏ hơn.");
      return;
    }

    busy.current=true;
    setIsReading(true);
    try {
      const readScope=await captureFinanceReadScope();
      if(readScope.ownerId!==scope.ownerId||!isFinanceReadScopeCurrent(readScope)||!mounted.current||currentScopeKey.current!==scopeKey)throw new Error("Không gian tài chính đã thay đổi.");
      // Duplicate detection is intentionally all-time, not limited to the
      // currently visible date filter. This makes re-importing an exported
      // file idempotent across month/quarter/year views.
      const [rawText, existingTransactions] = await Promise.all([
        file.text(),
        getTransactions(),
      ]);
      if(!mounted.current||currentScopeKey.current!==scopeKey||!isFinanceReadScopeCurrent(readScope))throw new Error("Không gian tài chính đã thay đổi.");
      const csvText=convertBankStatement(rawText,mapping);
      const nextPreview = flagImportReview(buildTransactionCsvImportPreviewWithRules({
        csvText,
        wallets,
        categories,
        rules:mapping.profile==="myfinance"?rules:rules.filter(rule=>!rule.actionWalletId),
        existingTransactions,
      }),existingTransactions);
      previewSource.current={text:csvText,scope:readScope,key:scopeKey,profile:mapping.profile};
      setPreview(nextPreview);
      if (nextPreview.fatalError) setLoadError(nextPreview.fatalError);
    } catch (error) {
      console.error("[TransactionCsvImportModal] file preflight failed:", error);
      setLoadError(
        error instanceof Error
          ? error.message
          : "Không thể đọc hoặc đối chiếu file CSV. Vui lòng thử lại.",
      );
    } finally {
      busy.current=false;
      setIsReading(false);
    }
  }

  async function handleImport() {
    const accepted=previewSource.current;
    if (!preview || !canImport || !accepted || !scope || busy.current) return;
    busy.current=true;
    setIsImporting(true);
    setProcessedCount(0);
    setLoadError(null);
    const failures: Array<{ rowNumber: number; error: string }> = [];
    let importedCount = 0;
    let attempted=0;
    const isCurrent=()=>mounted.current&&currentScopeKey.current===accepted.key&&isFinanceReadScopeCurrent(accepted.scope);
    try {
      if(!isCurrent())throw new Error("Không gian tài chính đã thay đổi. Chọn lại sao kê.");
      // Revalidate the entire approved preview against authoritative inputs.
      // Any changed draft or status requires explicit confirmation again.
      const [existingTransactions,latestWallets,latestCategories,latestRules]=await Promise.all([getTransactions(),getWallets(),getCategories(),getTransactionRules()]);
      if(!isCurrent())throw new Error("Không gian tài chính đã thay đổi.");
      const nextPreview=flagImportReview(buildTransactionCsvImportPreviewWithRules({
        csvText:accepted.text,wallets:latestWallets,categories:latestCategories,
        rules:accepted.profile==="myfinance"?latestRules:latestRules.filter(rule=>!rule.actionWalletId),
        existingTransactions,
      }),existingTransactions);
      if(JSON.stringify(nextPreview)!==JSON.stringify(preview)){
        setPreview(nextPreview);
        setLoadError("Dữ liệu hoặc quy tắc đã thay đổi. Kiểm tra bản xem trước mới rồi xác nhận lại.");
        return;
      }
      const rows=await Promise.all(preview.rows.filter(row=>row.status==="ready"&&row.draft).map(async row=>({
        rowNumber:row.rowNumber,transaction:{...row.draft!,id:await createImportTransactionId(scope.ownerId,row.draft!)}
      })));
      if(!isCurrent())throw new Error("Không gian tài chính đã thay đổi.");
      // Each row is atomic with wallet effects; earlier successful rows remain real.
      // A failed/ambiguous response stops the batch. Stable IDs prevent a
      // retry from reapplying the same exact row while its PK remains present.
      for (let index = 0; index < rows.length; index += 1) {
        if(!isCurrent())break;
        const row = rows[index];
        attempted++;
        try{
          const result = await addTransaction(row.transaction,accepted.scope);
          if (result.error) {
            // Do not classify an ambiguous response as a successful write.
            // Confirm only an exact persisted ID+fingerprint in the same scope.
            if(isCurrent()){
              const ledger=await getTransactions();
              const match=isCurrent()&&ledger.some(tx=>tx.id===row.transaction.id&&buildTransactionCsvFingerprint(tx)===buildTransactionCsvFingerprint(row.transaction));
              if(match){importedCount++;setProcessedCount(index+1);continue;}
            }
            failures.push({ rowNumber: row.rowNumber, error: result.error });
            break;
          }
          importedCount += 1;
        }catch{
          failures.push({rowNumber:row.rowNumber,error:"Chưa xác minh kết quả ghi. Chọn lại file để đối chiếu trước khi thử lại."});
          break;
        }
        setProcessedCount(index + 1);
      }
      if(!isCurrent())return;
      const result:ImportRunResult={importedCount,duplicateCount: preview.duplicateCount,failures,unprocessedCount:rows.length-attempted};
      setRunResult(result);
      if(!appendImportReceipt(scope,{id:crypto.randomUUID(),savedAt:new Date().toISOString(),imported:importedCount,duplicates:preview.duplicateCount,failed:failures.length,unprocessed:result.unprocessedCount}))setLoadError("Không lưu được lịch sử trên thiết bị. Kết quả ghi giao dịch không bị thay đổi.");
      setHistoryVersion(v=>v+1);
      if(importedCount>0||attempted>0)await onImported(result);
    }catch(error){
      if(isCurrent())setLoadError(error instanceof Error?error.message:"Không thể kiểm tra sao kê. Chưa xác nhận thêm giao dịch.");
    }finally{
      busy.current=false;
      setIsImporting(false);
    }
  }

  const history=scope?readImportReceipts(scope):[];
  function changeMapping(patch:Partial<StatementMapping>){
    previewSource.current=null;setPreview(null);setRunResult(null);setFileName("");setLoadError(null);
    setMapping(previous=>({...previous,...patch}));
  }

  return (
    <div className="fixed inset-0 overflow-x-hidden z-130 flex items-stretch justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-csv-import-title"
        aria-describedby="transaction-csv-import-description"
        className="flex h-dvh w-full max-w-3xl flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[calc(100dvh-2rem)] sm:rounded-4xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6 sm:py-5">
          <div className="min-w-0">
            <div className="flex size-9 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
              <FileSpreadsheet size={18} />
            </div>
            <h2
              id="transaction-csv-import-title"
              className="mt-3 text-xl font-black tracking-tight text-slate-900"
            >
              Nhập giao dịch từ CSV
            </h2>
            <p
              id="transaction-csv-import-description"
              className="mt-1 max-w-xl text-xs font-medium leading-5 text-slate-500"
            >
              Kiểm tra trước khi ghi. File CSV xuất từ MyFinance có thể nhập lại trực tiếp; tên cột tiếng Anh phổ biến cũng được nhận diện tự động.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            aria-label="Đóng nhập CSV"
            className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 transition hover:bg-slate-200 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Chọn file CSV"
          />

          <div className="mb-3 rounded-2xl border border-slate-200 p-3">
            <label className="block text-xs font-bold text-slate-700">Mẫu nhập sao kê
              <select value={mapping.profile} disabled={isReading||isImporting} onChange={event=>changeMapping({profile:event.target.value as StatementProfile})} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">
                <option value="myfinance">CSV MyFinance (đầy đủ cột)</option>
                <option value="signed-vnd">Sao kê VND · Date, Description, Amount (+ thu / − chi)</option>
                <option value="debit-credit-vnd">Sao kê VND · Date, Description, Debit, Credit</option>
              </select>
            </label>
            {mapping.profile!=="myfinance"&&<div className="mt-3 grid gap-2 sm:grid-cols-3">
              <label className="text-xs font-bold text-slate-700">Ví sao kê<select value={mapping.walletId} disabled={isReading||isImporting} onChange={e=>changeMapping({walletId:e.target.value})} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-2"><option value="">Chọn ví</option>{wallets.filter(w=>w.type!=="investment").map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-700">Danh mục thu<select value={mapping.incomeCategoryId} disabled={isReading||isImporting} onChange={e=>changeMapping({incomeCategoryId:e.target.value})} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-2"><option value="">Chọn danh mục</option>{categories.filter(c=>c.type==="income").map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-700">Danh mục chi<select value={mapping.expenseCategoryId} disabled={isReading||isImporting} onChange={e=>changeMapping({expenseCategoryId:e.target.value})} className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 px-2"><option value="">Chọn danh mục</option>{categories.filter(c=>c.type==="expense").map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <p className="text-[11px] leading-5 text-slate-500 sm:col-span-3">Chỉ hỗ trợ mẫu cột đã chọn, số nguyên VND. Chuyển tiền nội bộ cần dùng mẫu MyFinance, không suy đoán loại giao dịch. Quy tắc đổi ví bị loại khỏi sao kê. Kiểm tra danh mục và các giao dịch trùng trước khi xác nhận.</p>
            </div>}
          </div>
          <div className="rounded-3xl border border-dashed border-blue-200 bg-blue-50/40 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-800">
                  {fileName || "Chọn file giao dịch"}
                </p>
                <p className="mt-1 text-[11px] leading-5 text-slate-500">
                  Tối đa {TRANSACTION_CSV_IMPORT_MAX_ROWS} dòng/lần, 2 MB. {mapping.profile==="myfinance"?"Cột bắt buộc: Ngày, Loại, Danh mục, Ví, Số tiền.":"Chuẩn hóa tiêu đề theo mẫu sao kê đã chọn."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={isReading || isImporting || !scope || role==="viewer"}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-black text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isReading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Upload size={16} />
                )}
                {isReading ? "Đang kiểm tra..." : "Chọn CSV"}
              </button>
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] leading-5 text-slate-600">
            <strong className="text-slate-800">Quy tắc an toàn:</strong> Thu/Chi cần khớp Danh mục và Ví hiện có. Chuyển tiền dùng “Ví A -&gt; Ví B” hoặc cột Ví nhận. Dòng trùng hoàn toàn với lịch sử sẽ tự bỏ qua. Nhập dữ liệu dùng cùng bộ máy tài chính với thao tác thêm thủ công nên ảnh hưởng số dư Ví tương ứng.
          </div>

          {loadError ? (
            <div className="mt-4 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{loadError}</span>
            </div>
          ) : null}

          {preview && !preview.fatalError ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatusCard label="Sẵn sàng" value={preview.readyCount} tone="ready" />
                <StatusCard label="Theo quy tắc" value={preview.ruleAppliedCount ?? 0} tone="rule" />
                <StatusCard label="Trùng" value={preview.duplicateCount} tone="duplicate" />
                <StatusCard label="Lỗi" value={preview.errorCount} tone="error" />
              </div>

              {preview.errorCount > 0 ? (
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold leading-5 text-amber-800">
                  Hãy sửa tất cả dòng lỗi rồi chọn lại CSV. MyFinance không âm thầm bỏ qua dữ liệu không hợp lệ.
                </div>
              ) : null}

              <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                  <p className="text-xs font-black text-slate-700">Xem trước</p>
                  <p className="text-[10px] font-bold text-slate-400">
                    {preview.rows.length>20?<button type="button" onClick={()=>setShowAll(v=>!v)} className="min-h-10 font-bold text-blue-700">{showAll?"Thu gọn":`Xem toàn bộ ${preview.rows.length} dòng`}</button>:`${preview.rows.length} dòng`}
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-[760px] w-full text-left text-xs">
                    <thead className="bg-white text-[10px] font-black uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="px-3 py-2">Dòng</th>
                        <th className="px-3 py-2">Trạng thái</th>
                        <th className="px-3 py-2">Ngày</th>
                        <th className="px-3 py-2">Loại</th>
                        <th className="px-3 py-2">Số tiền</th>
                        <th className="px-3 py-2">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {preview.rows.slice(0, showAll?preview.rows.length:20).map((row) => (
                        <tr key={`${row.rowNumber}-${row.fingerprint ?? "error"}`}>
                          <td className="px-3 py-2 font-black text-slate-500">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2">
                            <RowStatus status={row.status} />
                          </td>
                          <td className="px-3 py-2 font-bold text-slate-700">
                            {row.draft?.date ?? "—"}
                          </td>
                          <td className="px-3 py-2 font-bold text-slate-700">
                            {row.draft?.type === "income"
                              ? "Thu"
                              : row.draft?.type === "expense"
                                ? "Chi"
                                : row.draft?.type === "transfer"
                                  ? "Chuyển"
                                  : "—"}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap font-black tabular-nums text-slate-800">
                            {row.draft ? formatVND(row.draft.amount) : "—"}
                          </td>
                          <td className="max-w-[320px] px-3 py-2 text-slate-500">
                            {row.errors.length > 0
                              ? row.errors.join(" · ")
                              : row.status === "duplicate"
                                ? "Đã có trong lịch sử hoặc trùng trong file"
                                : row.appliedRuleName
                                  ? `Quy tắc: ${row.appliedRuleName}${row.draft?.note ? ` · ${row.draft.note}` : ""}`
                                  : row.draft?.note || "Sẵn sàng nhập"}
                            {row.draft&&<p className="mt-1 font-bold text-slate-700">Ví: {wallets.find(w=>w.id===row.draft?.walletId)?.name??row.draft.walletId} · Danh mục: {categories.find(c=>c.id===row.draft?.categoryId)?.name??(row.draft.type==="transfer"?"Chuyển ví":row.draft.categoryId)}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          {isImporting && preview ? (
            <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
              <div className="flex items-center justify-between gap-3 text-xs font-black text-blue-700">
                <span>Đang nhập giao dịch...</span>
                <span>
                  {processedCount}/{preview.readyCount}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-blue-100">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{
                    width:
                      preview.readyCount > 0
                        ? `${Math.round((processedCount / preview.readyCount) * 100)}%`
                        : "0%",
                  }}
                />
              </div>
            </div>
          ) : null}

          {runResult ? (
            <div
              className={
                "mt-4 rounded-2xl border p-4 " +
                (runResult.failures.length === 0
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-amber-200 bg-amber-50")
              }
            >
              <div className="flex items-start gap-3">
                {runResult.failures.length === 0 ? (
                  <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle size={19} className="mt-0.5 shrink-0 text-amber-600" />
                )}
                <div>
                  <p className="text-sm font-black text-slate-800">
                    Đã nhập {runResult.importedCount} giao dịch
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    Bỏ qua {runResult.duplicateCount} dòng trùng. {runResult.failures.length > 0 ? `${runResult.failures.length} dòng chưa xác minh ghi thành công.` : "Không có lỗi ghi dữ liệu."} {runResult.unprocessedCount>0?`Còn ${runResult.unprocessedCount} dòng chưa xử lý.`:""}
                  </p>
                  {runResult.failures.length > 0 ? (
                    <div className="mt-2 space-y-1 text-[11px] font-bold text-amber-800">
                      {runResult.failures.slice(0, 8).map((failure) => (
                        <p key={`${failure.rowNumber}-${failure.error}`}>
                          Dòng {failure.rowNumber}: {failure.error}
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
          {history.length>0&&<section key={historyVersion} className="mt-4 rounded-2xl border border-slate-200 p-3"><h3 className="text-sm font-bold text-slate-800">Lịch sử nhập trên thiết bị</h3><p className="mt-1 text-[11px] text-slate-500">Theo tài khoản và workspace hiện tại. Không lưu file sao kê hoặc nội dung giao dịch.</p>{history.slice(0,5).map(r=><p key={r.id} className="mt-2 text-xs text-slate-600">{new Date(r.savedAt).toLocaleString("vi-VN")} · {r.imported} đã ghi/đã xác nhận · {r.duplicates} trùng · {r.failed} chưa xác minh · {r.unprocessed} chưa xử lý</p>)}</section>}
        </div>

        <div className="shrink-0 border-t border-slate-100 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="min-h-11 flex-1 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {runResult ? "Đóng" : "Hủy"}
            </button>
            {!runResult ? (
              <button
                type="button"
                onClick={() => void handleImport()}
                disabled={!canImport}
                className="min-h-11 flex-1 rounded-2xl bg-blue-600 px-4 text-sm font-black text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isImporting
                  ? `Đang nhập ${processedCount}/${preview?.readyCount ?? 0}`
                  : preview?.readyCount
                    ? `Nhập ${preview.readyCount} giao dịch`
                    : "Kiểm tra CSV trước"}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "ready" | "rule" | "duplicate" | "error";
}) {
  const styles = {
    ready: "border-emerald-200 bg-emerald-50 text-emerald-700",
    rule: "border-violet-200 bg-violet-50 text-violet-700",
    duplicate: "border-slate-200 bg-slate-50 text-slate-600",
    error: "border-rose-200 bg-rose-50 text-rose-700",
  };
  return (
    <div className={`rounded-2xl border p-3 text-center ${styles[tone]}`}>
      <p className="text-[10px] font-black uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-xl font-black tabular-nums">{value}</p>
    </div>
  );
}

function RowStatus({ status }: { status: "ready" | "duplicate" | "error" }) {
  const labels = {
    ready: "Sẵn sàng",
    duplicate: "Trùng",
    error: "Lỗi",
  };
  const styles = {
    ready: "bg-emerald-50 text-emerald-700",
    duplicate: "bg-slate-100 text-slate-600",
    error: "bg-rose-50 text-rose-700",
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-black ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}
