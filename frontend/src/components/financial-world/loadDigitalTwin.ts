import {loadPlannerSnapshot,loadSavedPlans,verifyPlannerScope,type PlannerScope,type SavedPlan} from "@/src/lib/goals/lifePlannerStorage";
import {loadFinancialCalendar} from "@/src/lib/recurring/financialCalendarStorage";
import {getFinanceScopeRevision} from "@/src/services/finance/householdService";
import {formatLocalISODate} from "@/src/lib/date/calendarDate";
import {buildTwinUpcoming} from "./financialWorldDigitalTwin";
import type {PlanSnapshot} from "@/src/lib/goals/lifePlanner";

export type TwinData={snapshot:PlanSnapshot;upcoming:ReturnType<typeof buildTwinUpcoming>;plans:SavedPlan[];plansError:string};
export async function loadDigitalTwin(scope:PlannerScope,now=new Date()):Promise<TwinData>{
  const revision=getFinanceScopeRevision();
  await verifyPlannerScope(scope,revision);
  const [snapshot,calendar,saved]=await Promise.all([
    loadPlannerSnapshot(scope,now),loadFinancialCalendar(scope),
    loadSavedPlans(scope).then(plans=>({plans,error:""}),()=>({plans:[] as SavedPlan[],error:"Không đọc được kịch bản đã lưu. Kiểm tra P11; vẫn có thể mô phỏng tạm thời."})),
  ]);
  await verifyPlannerScope(scope,revision);
  return {snapshot,upcoming:buildTwinUpcoming(calendar,formatLocalISODate(now)),plans:saved.plans,plansError:saved.error};
}
