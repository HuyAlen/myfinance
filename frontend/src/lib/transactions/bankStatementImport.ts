import type { Transaction } from "@/src/types/finance";
import { buildTransactionCsvFingerprint, parseCsvRecords, parseTransactionCsvAmount, parseTransactionCsvDate, TRANSACTION_CSV_IMPORT_MAX_ROWS, type TransactionCsvImportPreview } from "./transactionCsvImport";

export type StatementProfile = "myfinance" | "signed-vnd" | "debit-credit-vnd";
export type StatementMapping = {profile:StatementProfile;walletId:string;incomeCategoryId:string;expenseCategoryId:string};

const quote=(value:string)=>'"'+value.replaceAll('"','""')+'"';
/** Explicit generic VND templates, not auto-detection of a bank or currency.
 * Normalize once to the existing CSV contract, preserving multiline notes.
 */
export function convertBankStatement(text:string,mapping:StatementMapping):string {
  if(mapping.profile==="myfinance")return text;
  if(!mapping.walletId)throw new Error("Chọn ví nhận sao kê.");
  const parsed=parseCsvRecords(text);
  if(parsed.fatalError)throw new Error(parsed.fatalError);
  const expected=mapping.profile==="signed-vnd"?["date","description","amount"]:["date","description","debit","credit"];
  const headers=parsed.records[0]?.fields.map(x=>x.trim().toLowerCase());
  if(!headers||headers.length!==expected.length||headers.some((x,i)=>x!==expected[i]))throw new Error("Tiêu đề sao kê phải đúng mẫu: "+expected.join(","));
  const records=parsed.records.slice(1);
  if(!records.length||records.length>TRANSACTION_CSV_IMPORT_MAX_ROWS)throw new Error("Sao kê cần từ 1 đến 500 giao dịch.");
  const lines=["Date,Type,Category,Wallet,Amount,Description"];
  for(const record of records){
    const fail=(reason:string):never=>{throw new Error("Dòng "+record.sourceRowNumber+": "+reason);};
    const fields=record.fields.map(x=>x.trim());
    if(fields.length!==expected.length)fail("Số cột không đúng mẫu.");
    const date=parseTransactionCsvDate(fields[0]);
    if(!date)fail("Ngày không hợp lệ.");
    let amount:number|null=null;
    let type:"income"|"expense";
    if(mapping.profile==="signed-vnd"){
      const signed=fields[2];
      // The template explicitly defines negative as debit; no guessed FX,
      // accounting parentheses, decimals, or ambiguous locale conversion.
      type=signed.startsWith("-")?"expense":"income";
      amount=parseTransactionCsvAmount(signed.replace(/^-/,""));
    }else{
      const blankOrZero=(s:string)=>s===""||/^0+$/.test(s);
      const debit=blankOrZero(fields[2])?0:parseTransactionCsvAmount(fields[2]);
      const credit=blankOrZero(fields[3])?0:parseTransactionCsvAmount(fields[3]);
      if(debit===null||credit===null||Number(debit>0)+Number(credit>0)!==1)fail("Chỉ một trong Debit/Credit được có số tiền dương.");
      type=Number(debit)>0?"expense":"income";
      amount=Number(debit)>0?debit:credit;
    }
    if(!amount||!Number.isSafeInteger(amount))fail("Số tiền VND phải là số nguyên dương hợp lệ.");
    const category=type==="income"?mapping.incomeCategoryId:mapping.expenseCategoryId;
    if(!category)fail("Chọn danh mục mặc định phù hợp.");
    lines.push([date!,type,category,mapping.walletId,String(amount),fields[1]].map(quote).join(","));
  }
  return lines.join("\r\n");
}

/** ID stability across identical approved imports/retries, not a bank's unique
 * transaction reference. Existing exact-duplicate policy remains conservative.
 */
export async function createImportTransactionId(ownerId:string,transaction:Parameters<typeof buildTransactionCsvFingerprint>[0]){
  if(!ownerId)throw new Error("Thiếu phạm vi tài chính.");
  const bytes=new Uint8Array((await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(["myfinance-csv-import-v1",ownerId,buildTransactionCsvFingerprint(transaction)])))).slice(0,16));
  bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}

export function importReviewKey(transaction:Pick<Transaction,"date"|"type"|"amount"|"walletId"|"transferToWalletId"|"note">){
  return JSON.stringify([transaction.date.slice(0,10),transaction.type,transaction.amount,transaction.walletId,transaction.transferToWalletId??"",transaction.note.normalize("NFC").toLowerCase().trim().replace(/\s+/g," ")]);
}
/** Different category alone must not silently re-import the same bank row.
 * Flag ambiguous matches for manual review, rather than auto-merge/delete.
 */
export function flagImportReview(preview:TransactionCsvImportPreview,existing:Transaction[]):TransactionCsvImportPreview{
  if(preview.fatalError)return preview;
  const known=new Set(existing.map(importReviewKey));
  const rows=preview.rows.map(row=>{
    if(row.status!=="ready"||!row.draft)return row;
    const key=importReviewKey(row.draft);
    if(known.has(key))return {...row,status:"error" as const,errors:["Có giao dịch cùng ngày, số tiền, ví và nội dung. Rà soát trước khi nhập." ]};
    known.add(key);
    return row;
  });
  return {...preview,rows,readyCount:rows.filter(r=>r.status==="ready").length,duplicateCount:rows.filter(r=>r.status==="duplicate").length,errorCount:rows.filter(r=>r.status==="error").length};
}
