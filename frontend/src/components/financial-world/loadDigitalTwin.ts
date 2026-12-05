import {loadPlannerSnapshot,loadSavedPlans,verifyPlannerScope,type PlannerScope,type SavedPlan} from "@/src/lib/goals/lifePlannerStorage";
import {loadFinancialCalendar} from "@/src/lib/recurring/financialCalendarStorage";
import {getFinanceScopeRevision} from "@/src/services/finance/householdService";
import {formatLocalISODate} from "@/src/lib/date/calendarDate";
import {buildTwinUpcoming} from "./financialWorldDigitalTwin";
import type {PlanSnapshot} from "@/src/lib/goals/lifePlanner";

export type TwinData={
  snapshot:PlanSnapshot|null;
  upcoming:ReturnType<typeof buildTwinUpcoming>|null;
  plans:SavedPlan[];
  plannerError:string;calendarError:string;plansError:string;
};
export async function loadDigitalTwin(scope:PlannerScope,now=new Date()):Promise<TwinData>{
  const revision=getFinanceScopeRevision();
  await verifyPlannerScope(scope,revision);
  // An invalid/deleted goal or a missing saved-plan table must not remove the
  // independent P12 calendar. Conversely, P12 failure must not invent a forecast.
  const [planner,calendar,saved]=await Promise.all([
    loadPlannerSnapshot(scope,now).then(snapshot=>({snapshot,error:""}),()=>({snapshot:null,error:"Không đọc được dữ liệu mô phỏng P11. Kiểm tra mục tiêu hoặc tải lại."})),
    loadFinancialCalendar(scope).then(data=>buildTwinUpcoming(data,formatLocalISODate(now))).then(upcoming=>({upcoming,error:""}),()=>({upcoming:null,error:"Không tải được lịch và dự báo P12. Vui lòng tải lại."})),
    loadSavedPlans(scope).then(plans=>({plans,error:""}),()=>({plans:[] as SavedPlan[],error:"Không đọc được kịch bản đã lưu. Kiểm tra P11; vẫn có thể mô phỏng tạm thời."})),
  ]);
  // A stale/mixed owner response rejects the entire result even if an individual
  // read failed and was converted to a recoverable source-specific error.
  await verifyPlannerScope(scope,revision);
  return {snapshot:planner.snapshot,upcoming:calendar.upcoming,plans:saved.plans,
    plannerError:planner.error,calendarError:calendar.error,plansError:saved.error};
}
