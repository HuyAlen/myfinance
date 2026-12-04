import { supabase } from "@/src/lib/supabase";
import { getCachedFinanceOwnerUserId, getFinanceScopeRevision } from "@/src/services/finance/householdService";
import { getCategories,getTransactions,getWallets,getDebts,getSavings,getGoals } from "@/src/services/finance/financeStorage";
import type { CalendarData } from "./financialCalendar";
export type CalendarScope={userId:string;ownerId:string};
const LOCAL_UI_MODE=process.env.NODE_ENV==="development"&&process.env.NEXT_PUBLIC_LOCAL_UI_MODE==="true";
async function verifyScope(scope:CalendarScope,revision:number){
  if(LOCAL_UI_MODE)return;
  const {data,error}=await supabase.auth.getSession();
  if(error||data.session?.user.id!==scope.userId||getCachedFinanceOwnerUserId(scope.userId)!==scope.ownerId||getFinanceScopeRevision()!==revision)
    throw new Error("Không gian tài chính đã thay đổi. Vui lòng tải lại.");
}
/** Full transactions required for legacy recurring anchors and early-payment matching.
 * Reuse complete-row storage APIs; fail closed instead of showing false empty data.
 */
export async function loadFinancialCalendar(scope:CalendarScope):Promise<CalendarData>{
  const revision=getFinanceScopeRevision();
  await verifyScope(scope,revision);
  const [categories,transactions,wallets,debts,savings,goals]=await Promise.all([
    getCategories(),getTransactions(),getWallets(),getDebts(),getSavings(),getGoals()
  ]);
  await verifyScope(scope,revision);
  return {categories,transactions,wallets,debts,savings,goals};
}
