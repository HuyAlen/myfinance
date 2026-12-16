/** Device-local review receipts only. No raw statements, account numbers,
 * notes, transaction IDs or global history migration. Not an audit authority.
 */
export type DeviceLedgerScope={actorId:string;ownerId:string;workspaceId:string};
export function deviceLedgerKey(scope:DeviceLedgerScope,kind:"import"|"closing"|"legacy-review"){
  if(!scope.actorId||!scope.ownerId||!scope.workspaceId)throw new Error("Missing ledger scope");
  return "myfinance:p9:"+kind+":"+JSON.stringify([scope.actorId,scope.ownerId,scope.workspaceId]);
}
export type ImportReceipt={id:string;savedAt:string;imported:number;duplicates:number;failed:number;unprocessed:number};
export function readImportReceipts(scope:DeviceLedgerScope):ImportReceipt[]{
  try{
    const data:unknown=JSON.parse(localStorage.getItem(deviceLedgerKey(scope,"import"))??"[]");
    if(!Array.isArray(data))return [];
    return data.filter((r):r is ImportReceipt=>r&&typeof r.id==="string"&&typeof r.savedAt==="string"&&Number.isFinite(Date.parse(r.savedAt))&&["imported","duplicates","failed","unprocessed"].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0&&r[k]<=500)).slice(0,30);
  }catch{return []}
}
export function appendImportReceipt(scope:DeviceLedgerScope,receipt:ImportReceipt){
  try{const next=[receipt,...readImportReceipts(scope).filter(r=>r.id!==receipt.id)].slice(0,30);localStorage.setItem(deviceLedgerKey(scope,"import"),JSON.stringify(next));return true}catch{return false}
}
