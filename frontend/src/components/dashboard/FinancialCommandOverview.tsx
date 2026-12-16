"use client";

import Link from "next/link";
import { ArrowUpRight, CalendarClock, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import type { CommandSnapshot } from "@/src/lib/finance/commandSnapshot";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { formatISODateForDisplay, type DateDisplayFormat } from "@/src/lib/date/dateDisplay";

const reasonText = {
  checking: "Đang xác minh dữ liệu",
  verified: "Đã tải dữ liệu",
  unverified: "Chưa xác minh được lần đồng bộ mới",
  period: "Chỉ áp dụng cho tháng hiện tại",
  "no-budget": "Chưa thiết lập ngân sách",
  "excluded-schedules": "Còn lịch định kỳ bị loại; cần rà soát",
  "no-schedules": "Chưa có lịch định kỳ hợp lệ",
};

export default function FinancialCommandOverview({snapshot,dateDisplayFormat,onRetry,onDetails}:{snapshot:CommandSnapshot;dateDisplayFormat:DateDisplayFormat;onRetry:()=>void;onDetails:()=>void}) {
  const {safe,forecast,actual,health}=snapshot;
  const day=(value:string)=>formatISODateForDisplay(value,dateDisplayFormat);
  const next=forecast.available?forecast.value.checkpoints.find(p=>p.days===30):undefined;
  return (
    <section data-command-center="v4" data-command-validation={snapshot.validation} aria-labelledby="command-center-title" className="min-w-0 rounded-3xl border border-[#C6D8E6] bg-white p-3.5 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[#2F80ED]">Financial Command Center</p>
          <h2 id="command-center-title" className="mt-1 text-xl font-extrabold text-[#23466F] sm:text-2xl">Điều hành tài chính</h2>
          <p className="mt-1 text-xs leading-5 text-[#60778D]">Thu/chi: {day(snapshot.period.startDate)} – {day(snapshot.period.endDate)}. Thanh khoản và lịch: {day(snapshot.asOf)}.</p>
        </div>
        <button type="button" onClick={onDetails} className="min-h-11 rounded-xl border border-blue-200 px-3 text-xs font-bold text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500">Chi tiết & tùy chỉnh</button>
      </div>
      {snapshot.validation !== "verified" && <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
        <span>{reasonText[snapshot.validation]}. Các chỉ số quyết định được tạm ẩn; số liệu cũ ở các thẻ khác không phải xác minh mới.</span>
        <button type="button" onClick={onRetry} className="min-h-11 rounded-lg border border-amber-300 bg-white px-3 font-bold">Đồng bộ lại</button>
      </div>}
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          {label:"Tiền khả dụng",value:actual?formatVND(actual.liquid):"—",note:"Số dư ví hiện tại",icon:Wallet},
          {label:"Có thể chi an toàn",value:safe.available?formatVND(safe.value.amount):"—",note:safe.available?(safe.value.limitingConstraint==="budget"?"Giới hạn bởi ngân sách":"Giới hạn bởi thanh khoản"):reasonText[safe.reason],icon:ShieldCheck},
          {label:"Thu nhập trong kỳ",value:actual?formatVND(actual.income):"—",note:"Thu đã ghi nhận",icon:ArrowUpRight},
          {label:"Chi tiêu trong kỳ",value:actual?formatVND(actual.expense):"—",note:"Chi phí thực tế",icon:ArrowUpRight},
        ].map(({label,value,note,icon:Icon})=><div key={label} className="min-w-0 rounded-2xl border border-slate-200 bg-[#F7FAFD] p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#60778D]"><Icon size={15} className="shrink-0 text-[#2F80ED]" aria-hidden="true"/>{label}</div>
          <p className="mt-2 text-base font-black tabular-nums text-[#23466F] [overflow-wrap:anywhere] sm:text-xl">{value}</p>
          <p className="mt-1 text-[11px] leading-4 text-[#60778D]">{note}</p>
        </div>)}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#60778D]">Mức chi chỉ dựa trên ngân sách và lịch đã ghi nhận; không tính thu nhập chưa nhận hoặc bảo đảm các nghĩa vụ ngoài dữ liệu.</p>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-slate-200 p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#294A66]"><CalendarClock size={17} className="text-blue-600"/>Thanh khoản theo lịch · 30 ngày</div>
          <p className="mt-2 text-xl font-black tabular-nums [overflow-wrap:anywhere] text-[#23466F]">{next?formatVND(next.projectedBalance):"—"}</p>
          <p className="mt-1 text-xs leading-5 text-[#60778D]">{forecast.available?(forecast.value.firstNegativeDate?"Theo lịch hiện có, nguy cơ âm từ "+day(forecast.value.firstNegativeDate)+".":"Chỉ là kịch bản theo lịch hiện có, không bảo đảm đủ tiền.") : reasonText[forecast.reason]}</p>
          {snapshot.excludedScheduleCount>0&&snapshot.validation==="verified"&&<Link href="/recurring" className="mt-1 inline-flex min-h-11 items-center text-xs font-bold text-amber-800">{snapshot.excludedScheduleCount} lịch bị loại · Rà soát</Link>}
        </div>
        <div className="min-w-0 rounded-2xl border border-slate-200 p-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#294A66]"><ShieldCheck size={17} className="text-blue-600"/>Sức khỏe tài chính</div>
          <p className="mt-2 text-xl font-black tabular-nums text-[#23466F]">{health?health.total+"/100 · "+health.grade:"—"}</p>
          <p className="mt-1 text-xs leading-5 text-[#60778D]">{health?health.label+" · mô hình 10 yếu tố, không phải xếp hạng tín dụng.":"Chỉ hiển thị khi dữ liệu được xác minh và có đủ lịch sử ghi nhận."}</p>
          <Link href="/ai-insights" className="mt-1 inline-flex min-h-11 items-center text-xs font-bold text-blue-700">Xem các yếu tố <ArrowUpRight size={14}/></Link>
        </div>
      </div>
      <div className="mt-3 rounded-2xl border border-blue-100 bg-[#F7FAFD] p-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#294A66]"><Sparkles size={17} className="text-blue-600"/>Tóm tắt tài chính theo quy tắc</div>
        <p className="mt-1 text-xs leading-5 text-[#60778D]">{snapshot.actionCount===null?"Chưa đủ xác minh để tổng hợp.":snapshot.actionCount>0?snapshot.actionCount+" tín hiệu cần rà soát theo dữ liệu hiện có.":"Chưa phát hiện tín hiệu cần xử lý theo các quy tắc hiện có; không phải kết luận không có rủi ro."} {forecast.available&&forecast.value.firstNegativeDate?"Ưu tiên kiểm tra lịch thu chi và số dư ví.":""}</p>
        <Link href="/ai-insights" className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-bold text-blue-700">Mở AI Insights <ArrowUpRight size={14}/></Link>
      </div>
    </section>
  );
}
