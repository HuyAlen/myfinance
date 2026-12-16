import {describe,it,expect} from "vitest";
import {convertBankStatement,createImportTransactionId,flagImportReview} from "./bankStatementImport";
import {buildTransactionCsvImportPreview,parseTransactionCsvAmount} from "./transactionCsvImport";
import type {Transaction,Wallet,Category} from "@/src/types/finance";
const mapping={profile:"signed-vnd" as const,walletId:"w",incomeCategoryId:"inc",expenseCategoryId:"food"};
const wallets:Wallet[]=[{id:"w",name:"Bank",type:"bank",balance:1000}];
const categories:Category[]=[{id:"inc",name:"Salary",type:"income"},{id:"food",name:"Food",type:"expense",planningGroup:"variable"}];
const input={wallets,categories,existingTransactions:[]};
describe("P9 explicit statement mapping and retry",()=>{
  it("converts signed and split VND templates through the existing preview",()=>{
    const signed=convertBankStatement('Date;Description;Amount\n16/12/2026;"A, B";-100\n2026-12-17;Salary;2500',mapping);
    const split=convertBankStatement('Date,Description,Debit,Credit\n16/12/2026,"A, B",100,\n2026-12-17,Salary,,2500',{...mapping,profile:"debit-credit-vnd"});
    const a=buildTransactionCsvImportPreview({...input,csvText:signed});
    const b=buildTransactionCsvImportPreview({...input,csvText:split});
    expect(a.readyCount).toBe(2);expect(a.rows.map(r=>r.draft)).toEqual(b.rows.map(r=>r.draft));
    expect(a.rows[0].draft).toMatchObject({type:"expense",amount:100,walletId:"w",categoryId:"food",note:"A, B"});
  });
  it("rejects unrecognized formats, ambiguous amounts and invalid debit/credit",()=>{
    expect(()=>convertBankStatement("Date,Description,Currency,Amount\n2026-12-16,x,USD,100",mapping)).toThrow();
    expect(()=>convertBankStatement("Date,Description,Amount\n2026-12-16,x,1.25",mapping)).toThrow();
    expect(()=>convertBankStatement("Date,Description,Debit,Credit\n2026-12-16,x,10,20",{...mapping,profile:"debit-credit-vnd"})).toThrow();
    expect(parseTransactionCsvAmount("9007199254740993")).toBeNull();
    expect(parseTransactionCsvAmount("1.234,567")).toBeNull();
  });
  it("stable import ID uses owner and exact approved fingerprint",async()=>{
    const row:Transaction={id:"random",type:"expense",walletId:"w",categoryId:"food",date:"2026-12-16",amount:100,note:" A  B "};
    const id=await createImportTransactionId("owner-a",row);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await createImportTransactionId("owner-a",{...row,id:"other",note:"a b"})).toBe(id);
    expect(await createImportTransactionId("owner-b",row)).not.toBe(id);
    expect(await createImportTransactionId("owner-a",{...row,amount:101})).not.toBe(id);
  });
  it("blocks ambiguous same-bank-row/different-category matches instead of importing them",()=>{
    const preview=buildTransactionCsvImportPreview({...input,csvText:convertBankStatement("Date,Description,Amount\n2026-12-16,meal,-100",mapping)});
    const old={...preview.rows[0].draft!,id:"old",categoryId:"other"};
    const checked=flagImportReview(preview,[old]);
    expect(checked.readyCount).toBe(0);expect(checked.errorCount).toBe(1);
  });
});
