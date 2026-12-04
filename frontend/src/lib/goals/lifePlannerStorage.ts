import { supabase } from "@/src/lib/supabase";
import { getCachedFinanceOwnerUserId, getFinanceScopeRevision } from "@/src/services/finance/householdService";
import { getWallets,getSavings,getInvestments,getDebts,getForexAccounts,getForexCashTransactions,getGoals,getGoalFundingTransactions,getCategories,getTransactionsInRange } from "@/src/services/finance/financeStorage";
import { calculateBalanceSheetSnapshot,calculateFinanceFlowSnapshot } from "@/src/services/finance/financeCalculations";
import { formatLocalISODate,formatLocalYearMonth } from "@/src/lib/date/calendarDate";
import { derivePlanGoals,parsePlanAssumptions,type PlanAssumptions,type PlanSnapshot } from "./lifePlanner";
import { readCompleteRows } from "@/src/lib/finance/readCompleteRows";

export type PlannerScope={userId:string;ownerId:string};
export type SavedPlan={id:string;name:string;assumptions:PlanAssumptions;createdAt:string};
const LOCAL_UI_MODE=process.env.NODE_ENV==="development"&&process.env.NEXT_PUBLIC_LOCAL_UI_MODE==="true";

export async function verifyPlannerScope(scope:PlannerScope, revision:number){
  if(LOCAL_UI_MODE)return;
  const {data,error}=await supabase.auth.getSession();
  if(error||data.session?.user.id!==scope.userId||
    getCachedFinanceOwnerUserId(scope.userId)!==scope.ownerId||
    getFinanceScopeRevision()!==revision)throw new Error("Không gian tài chính đã thay đổi.");
}
export async function loadPlannerSnapshot(scope:PlannerScope, now=new Date()):Promise<PlanSnapshot>{
  const revision=getFinanceScopeRevision();
  await verifyPlannerScope(scope,revision);
  const observedFrom=formatLocalISODate(new Date(now.getFullYear(),now.getMonth()-6,1));
  const observedTo=formatLocalISODate(new Date(now.getFullYear(),now.getMonth(),0));
  const [wallets,savings,investments,debts,forexAccounts,forexCashTransactions,goals,funding,categories,transactions]=await Promise.all([
    getWallets(),getSavings(),getInvestments(),getDebts(),getForexAccounts(),getForexCashTransactions(),
    getGoals(),getGoalFundingTransactions(),getCategories(),getTransactionsInRange(observedFrom,observedTo),
  ]);
  await verifyPlannerScope(scope,revision);
  const sheet=calculateBalanceSheetSnapshot({wallets,savings,investments,debts,forexAccounts,forexCashTransactions});
  const flow=calculateFinanceFlowSnapshot({transactions,categories,forexCashTransactions,dateRange:{startDate:observedFrom,endDate:observedTo}});
  const observedMonths=new Set(transactions.map(t=>t.date.slice(0,7))).size;
  return {asOfMonth:formatLocalYearMonth(now),observedFrom,observedTo,observedMonths,
    currentCash:sheet.liquidAssets,currentNetWorth:sheet.netWorth,totalDebt:sheet.totalDebt,
    averageIncome:Math.round(flow.operatingCashIn/6),averageExpense:Math.round(flow.operatingCashOut/6),
    goals:derivePlanGoals(goals,savings,funding)};
}
type PlanRow={id:string;name:string;assumptions:unknown;created_at:string};
function fromRow(row:PlanRow):SavedPlan{
  const assumptions=parsePlanAssumptions(row.assumptions);
  if(!assumptions||typeof row.id!=="string"||typeof row.name!=="string"||typeof row.created_at!=="string")
    throw new Error("Kịch bản đã lưu không hợp lệ.");
  return {id:row.id,name:row.name,assumptions,createdAt:row.created_at};
}
export async function loadSavedPlans(scope:PlannerScope):Promise<SavedPlan[]>{
  if(LOCAL_UI_MODE)return [];
  const revision=getFinanceScopeRevision();await verifyPlannerScope(scope,revision);
  const {data,error}=await readCompleteRows(supabase.from("life_plan_scenarios")
    .select("id,name,assumptions,created_at",{count:"exact"}).eq("actor_user_id",scope.userId)
    .eq("finance_owner_user_id",scope.ownerId).order("id",{ascending:true}));
  await verifyPlannerScope(scope,revision);
  if(error||!data)throw new Error("Không tải được kịch bản đã lưu. Kiểm tra migration P11.");
  return (data as PlanRow[]).map(fromRow).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
}
export async function saveLifePlan(scope:PlannerScope,name:string,raw:PlanAssumptions):Promise<SavedPlan>{
  const assumptions=parsePlanAssumptions(raw);
  if(!assumptions||!name.trim()||name.trim().length>100)throw new Error("Tên hoặc giả định không hợp lệ.");
  if(LOCAL_UI_MODE)throw new Error("Chế độ demo không lưu vào Supabase.");
  const revision=getFinanceScopeRevision();await verifyPlannerScope(scope,revision);
  const {data,error}=await supabase.from("life_plan_scenarios")
    .insert({actor_user_id:scope.userId,finance_owner_user_id:scope.ownerId,name:name.trim(),assumptions})
    .select("id,name,assumptions,created_at").single();
  await verifyPlannerScope(scope,revision);
  if(error||!data)throw new Error("Không lưu được kịch bản. Kiểm tra migration P11 hoặc quyền truy cập.");
  return fromRow(data as PlanRow);
}
export async function deleteLifePlan(scope:PlannerScope,id:string):Promise<void>{
  if(LOCAL_UI_MODE)throw new Error("Chế độ demo không xóa dữ liệu Supabase.");
  const revision=getFinanceScopeRevision();await verifyPlannerScope(scope,revision);
  const {data,error}=await supabase.from("life_plan_scenarios").delete().eq("id",id)
    .eq("actor_user_id",scope.userId).eq("finance_owner_user_id",scope.ownerId).select("id").single();
  await verifyPlannerScope(scope,revision);
  if(error||!data)throw new Error("Không xóa được kịch bản.");
}
