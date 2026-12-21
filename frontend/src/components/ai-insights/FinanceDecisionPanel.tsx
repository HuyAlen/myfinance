"use client";

import { CategoryLabel } from "@/src/components/categories/CategoryIcon";
import Link from "next/link";
import { formatVND } from "@/src/services/finance/financeCalculations";
import type { FinanceDecisionPlan } from "@/src/services/finance/analytics/decisionIntelligence";
import { formatISODateForDisplay } from "@/src/lib/date/dateDisplay";
import { useAccountDateFormat } from "@/src/lib/date/dateFormatPreference";
import { resolveCommandForecast } from "@/src/lib/finance/commandSnapshot";

const money=(n:number)=>formatVND(n);
const month=(s:string)=>s.slice(5,7)+"/"+s.slice(0,4);

export default function FinanceDecisionPanel({plan,stale}:{plan:FinanceDecisionPlan;stale:boolean}) {
  const dateDisplayFormat = useAccountDateFormat();
  const day = (s: string) => formatISODateForDisplay(s, dateDisplayFormat);
  const {coverage,forecast}=plan;
  const forecastsAvailable=resolveCommandForecast({validation:stale?"unverified":"verified",forecast,validScheduleCount:plan.validScheduleCount,excludedScheduleCount:plan.excludedScheduleCount}).available;
  return <section data-finance-decision-plan="true" className="space-y-4">
    <div className="rounded-3xl border border-blue-100 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Trung tâm quyết định tài chính</p>
        <p className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-600">{stale?"Dữ liệu lần tải trước":"Dữ liệu đã tải"} · {day(plan.asOf)}</p>
      </div>
      <h2 className="mt-2 text-xl font-black text-slate-900 sm:text-2xl">Kế hoạch tài chính của bạn</h2>
      <p className="mt-1 text-xs leading-5 text-slate-600 sm:text-sm">Phân tích theo dữ liệu và quy tắc; không phải lời khuyên mua/bán. Không tự động ghi giao dịch, chuyển tiền hoặc sửa hạn mức.</p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Thu trong tháng",money(plan.currentFlow.income)],
          ["Chi thực trong tháng",money(plan.currentFlow.realExpense)],
          ["Thu trừ chi",money(plan.currentFlow.netCashFlow)],
          ["Tiền khả dụng",money(plan.sheet.liquidAssets)],
        ].map(([label,value])=><div key={label} className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50 p-3"><p className="text-xs text-slate-600">{label}</p><p className="mt-1 text-base font-black tabular-nums text-slate-900 [overflow-wrap:anywhere]">{value}</p></div>)}
      </div>
      <div className="mt-4 rounded-2xl border border-slate-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold text-slate-800">Độ phủ lịch sử đã kết thúc</p><p className="text-sm font-black text-blue-700">{coverage.monthCount}/6 tháng</p></div>
        <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
          {coverage.months.slice().reverse().map(m=><div key={m} className={"rounded-lg px-1 py-2 text-center text-xs "+(coverage.observedMonths.includes(m)?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-800")}><p className="font-bold">{month(m)}</p><p>{coverage.observedMonths.includes(m)?"Có ghi nhận":"Thiếu ghi nhận"}</p></div>)}
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-600">Có giao dịch thu/chi không chứng minh sổ đã đầy đủ. Không xem tháng thiếu ghi nhận là tháng không chi tiêu.</p>
      </div>
    </div>
    <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-black text-slate-900">Việc cần rà soát</h3><span className="text-xs font-bold text-slate-600">{plan.actionCount} tín hiệu · tối đa 5 ưu tiên</span></div>
      {stale ? <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Dữ liệu chưa đồng bộ lại. Hãy tải lại trước khi sử dụng đề xuất.</p> : plan.actions.length===0 ? <p className="mt-3 text-sm leading-6 text-slate-600">Chưa phát hiện tín hiệu theo các quy tắc trên dữ liệu hiện có; không phải kết luận không có rủi ro.</p> :
        <div className="mt-3 space-y-2">{plan.actions.map(a=><div key={a.id} className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 p-3">
          <div className="min-w-0 flex-1"><p className={"text-xs font-bold "+(a.priority==="urgent"?"text-rose-700":"text-amber-700")}>{a.priority==="urgent"?"Ưu tiên cao":"Cần rà soát"}</p><p className="mt-1 text-sm font-bold text-slate-900 [overflow-wrap:anywhere]">{a.title}</p><p className="mt-1 text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">{a.evidence}</p></div>
          <Link href={a.href} className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-blue-200 px-3 text-xs font-bold text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500">Kiểm tra</Link>
        </div>)}</div>}
    </div>
    <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" data-scheduled-forecast="true">
      <h3 className="text-lg font-black text-slate-900">Thanh khoản theo lịch 30 · 60 · 90 ngày</h3>
      <p className="mt-1 text-xs leading-5 text-slate-600">Số dư ví khả dụng cộng thu/trừ chi định kỳ chưa ghi nhận. Không gồm chi ngoài lịch, khoản nợ chưa có lịch định kỳ, biến động thị trường hoặc giả định lợi suất; các khoản tương lai không được bảo đảm.</p>
      <p className="mt-2 text-xs font-bold text-slate-600">{plan.validScheduleCount} lịch hợp lệ · {forecast.eventCount} lần phát sinh dự kiến · {plan.excludedScheduleCount} lịch bị loại</p>
      {plan.excludedScheduleCount>0&&<p className="mt-2 rounded-xl bg-amber-50 p-2 text-xs text-amber-800">Dự báo không đầy đủ vì có lịch không hợp lệ, không thể đối soát hoặc nằm ngoài ví khả dụng.</p>}
      {!forecastsAvailable?<p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{stale?"Chưa xác minh lần đồng bộ mới; tạm ẩn dự báo.":"Chưa có lịch định kỳ hợp lệ để dự báo. Không coi số dư không đổi là dự báo an toàn."}</p>:<>
        {forecast.firstNegativeDate&&<p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">Nguy cơ âm thanh khoản từ {day(forecast.firstNegativeDate)} theo lịch hiện có.</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-3">{forecast.checkpoints.map(point=><div key={point.days} className="min-w-0 rounded-2xl border border-slate-200 p-3"><p className="text-xs font-bold text-slate-600">{point.days} ngày · {day(point.date)}</p><p className={"mt-1 text-lg font-black tabular-nums [overflow-wrap:anywhere] "+(point.projectedBalance<0?"text-rose-700":"text-blue-700")}>{money(point.projectedBalance)}</p><p className="mt-2 text-xs text-slate-600 [overflow-wrap:anywhere]">Thu theo lịch: {money(point.scheduledIncome)} · Chi theo lịch: {money(point.scheduledExpense)}</p></div>)}</div>
      </>}
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"><h3 className="text-lg font-black text-slate-900">Chi tiêu cần kiểm tra</h3><p className="mt-1 text-xs leading-5 text-slate-600">So tháng đã kết thúc với ba tháng trước; tăng ít nhất 50% và 100.000 ₫, có ít nhất hai tháng chi trong nhóm so sánh. Không gồm chuyển tiền hay phân bổ vốn.</p>
        {!plan.anomalyReady?<p className="mt-3 text-sm text-amber-700">Thiếu bốn tháng liên tiếp có ghi nhận thu/chi để so sánh.</p>:plan.anomalies.length===0?<p className="mt-3 text-sm text-slate-600">Không có danh mục đạt ngưỡng rà soát.</p>:<div className="mt-3 space-y-2">{plan.anomalies.slice(0,5).map(a=><div key={a.categoryId} className="rounded-xl border border-slate-200 p-3"><p className="font-bold text-slate-800 [overflow-wrap:anywhere]"><CategoryLabel category={{ name: a.name, type: "expense" }} wrap /> · +{a.increasePercent}%</p><p className="mt-1 text-xs text-slate-600 [overflow-wrap:anywhere]">{month(a.month)}: {money(a.amount)} · Bình quân trước đó: {money(a.baseline)}</p></div>)}</div>}
      </div>
      <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"><h3 className="text-lg font-black text-slate-900">Mục tiêu & mức tiếp xúc đầu tư</h3>
        <p className="mt-2 text-xs leading-5 text-slate-600">Kịch bản chia đều dòng tiền dư trung bình ba tháng đã kết thúc cho các mục tiêu còn thiếu. Không phải số tiền đã dành sẵn hoặc lịch chuyển tiền.</p>
        {plan.goalScenarios.length===0?<p className="mt-3 text-sm text-slate-600">Chưa có mục tiêu còn thiếu vốn theo dữ liệu đã tải.</p>:<div className="mt-3 space-y-2">{plan.goalScenarios.slice(0,5).map(g=><div key={g.id} className="rounded-xl bg-slate-50 p-3"><p className="text-sm font-bold text-slate-800 [overflow-wrap:anywhere]">{g.name} · {g.progress}%</p><p className="mt-1 text-xs text-slate-600 [overflow-wrap:anywhere]">Còn thiếu {money(g.remaining)} · {g.months===null?"Chưa đủ căn cứ ước tính": "Kịch bản "+g.months+" tháng, "+money(g.monthlyShare!)+"/tháng"}</p></div>)}</div>}
        <div className="mt-4 rounded-xl border border-slate-200 p-3"><p className="text-xs text-slate-600">Đầu tư + Forex / Tổng tài sản</p><p className="mt-1 text-lg font-black text-blue-700">{plan.investmentShare===null?"Chưa xác định":plan.investmentShare+"%"}</p><p className="text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">{money(plan.exposure)} theo giá trị ghi nhận, không phải định giá thị trường trực tiếp.</p></div>
      </div>
    </div>
  </section>;
}
