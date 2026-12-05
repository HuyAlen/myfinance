"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Map as MapIcon, Pause, Play, RotateCcw, Box, Minus, Plus, ChevronLeft, ChevronRight, Layers, Wallet, PiggyBank, TrendingUp, Waves, House, Link2, Flag, Sun, Moon, Sunrise, Sunset, CloudSun, Hand, Users, Car, Bird, Settings2, Compass } from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import { useSuppressGlobalFabsWhileOpen } from "@/src/components/layout/FabVisibilityProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { loadFinancialLandscape, loadHistoricalFinancialLandscape } from "./loadFinancialLandscape";
import { formatLocalYearMonth } from "@/src/lib/date/calendarDate";
import { emptyHistoricalLandscape, getHistoricalLandscapeVisual, resolveLandscapeMonthMode, type HistoricalLandscape } from "./financialLandscapeHistory";
import FinancialLandscapeTimeline from "./FinancialLandscapeTimeline";
import { useLandscapeImmersive } from "./useLandscapeImmersive";
import type { FinancialLandscape } from "./financialLandscapeModel";
import DigitalTwinWorkspace, { useDigitalTwin } from "./DigitalTwinWorkspace";
import { safeTwinVisual, twinZoneExplanation, type TwinFrame } from "./financialWorldDigitalTwin";
import { TWIN_CITY_LABELS } from "./financialWorldCity";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { formatAssetShare, getLandscapeVisual } from "./financialLandscapeVisual";
import { getFinancialWeather, LANDSCAPE_WEATHER_LABELS } from "./financialLandscapeWeather";
import styles from "./FinancialLandscape.module.css";
import { useLandscapeMotion } from "./useLandscapeMotion";
import { LANDSCAPE_QUALITY_MODES, LANDSCAPE_QUALITY_LABELS, type LandscapeQualityMode } from "./landscapeMobilePolicy";
import { DAYLIGHT_NOON, DAYLIGHT_MODES, DAYLIGHT_MODE_LABELS, DAYLIGHT_PHASE_LABELS, getLandscapeDaylight, type LandscapeDaylightMode } from "./landscapeDaylight";
import { useLandscapeDaylight } from "./useLandscapeDaylight";
import { getLandscapeTilt } from "./landscapeMotion";
import FinancialLandscapeWebGL, { type CameraCommand, type WebGLStatus } from "./FinancialLandscapeWebGL";
import type { CameraCommandAction } from "./landscape3DCamera";
import { LANDSCAPE_TOUR_ZONES, LANDSCAPE_TOUR_DWELL_MS, canRunLandscapeTour, nextLandscapeTourStep } from "./landscapeTour";
import { DEFAULT_FINANCIAL_WORLD_ZONE, FINANCIAL_WORLD_ZONES, getFinancialWorldZone, type FinancialWorldZoneId } from "./financialWorldZones";

type LoadState = { kind: "loading" | "error" } | { kind: "ready"; data: FinancialLandscape } | { kind: "historical"; history: HistoricalLandscape };

type Metric = { value: string; sub: string; short?: string; warning?: boolean; caution?: boolean; positive?: boolean; lines?: readonly string[] };

const displayMoney = (amount:number) => Number.isFinite(amount) ? formatVND(amount) : "—";

/** Share severity and labels between live and historical budgets. */
function getBudgetMetric(budgets: NonNullable<FinancialLandscape["budgets"]>, historical = false): Metric {
  if (budgets.count === 0) return historical
    ? { value: "—", sub: "Chưa có hạn mức lưu trong kỳ" }
    : { value: "Chưa lập ngân sách", sub: "Không có hạn mức trong tháng" };
  const status = budgets.atLimit + " chạm mức · " + budgets.near + " gần mức";
  return {
    value: budgets.over + "/" + budgets.count + " vượt mức",
    sub: historical ? status + " · Tính lại từ hạn mức đã lưu" : status,
    short: status,
    warning: budgets.over > 0,
    caution: budgets.over === 0 && (budgets.atLimit > 0 || budgets.near > 0),
    positive: budgets.over === 0 && budgets.atLimit === 0 && budgets.near === 0,
  };
}

function getFlowMetric(flow: FinancialLandscape["flow"]): Metric {
  const income = "Thu " + displayMoney(flow.income);
  const expense = "Chi " + displayMoney(flow.realExpense);
  return {
    value: displayMoney(flow.operatingNetCashFlow),
    sub: income + " · " + expense,
    lines: [income, expense],
    warning: Number.isFinite(flow.operatingNetCashFlow) && flow.operatingNetCashFlow < 0,
    positive: Number.isFinite(flow.operatingNetCashFlow) && flow.operatingNetCashFlow > 0,
  };
}

function getMetrics(data: FinancialLandscape, id: FinancialWorldZoneId): Metric {
  const { balance, flow, goals, budgets } = data;
  switch (id) {
    case "overview": return { value: displayMoney(balance.netWorth), sub: "Tổng tài sản " + displayMoney(balance.totalAssets) + " · Nợ " + displayMoney(balance.totalDebt), short: "Số dư hiện tại · Không theo kỳ giao dịch", warning: Number.isFinite(balance.netWorth) && balance.netWorth < 0 };
    case "wallets": return { value: displayMoney(balance.liquidAssets), sub: "Ví, ngân hàng, ví điện tử", short: "Tiền khả dụng" };
    case "savings": return { value: displayMoney(balance.savings), sub: "Quỹ dự phòng " + displayMoney(data.emergencyFund), short: "Số dư tích lũy" };
    case "investments": return { value: displayMoney(balance.investments + balance.forex), sub: data.forexFallbackCount > 0 ? "Forex: có tài khoản tạm tính theo vốn nạp ròng" : "Bao gồm Forex", short: data.forexFallbackCount > 0 ? "Forex · có giá trị ước tính" : "Bao gồm Forex" };
    case "cashflow": return getFlowMetric(flow);
    case "budgets": return budgets === null
      ? { value: "Chọn kỳ tháng", sub: "Hạn mức tính theo tháng" }
      : getBudgetMetric(budgets);
    case "debts": return { value: displayMoney(balance.totalDebt), sub: Number.isFinite(balance.debtRatio) && Number.isFinite(balance.totalAssets) && balance.totalAssets > 0 ? "Tỷ lệ nợ/tài sản " + balance.debtRatio + "%" : "Chưa xác định tỷ lệ nợ/tài sản" };
    case "goals": return goals.progress === null || !Number.isFinite(goals.progress)
      ? { value: "Chưa có mục tiêu", sub: "Thêm mục tiêu tích lũy" }
      : { value: goals.progress + "%", sub: goals.completed + "/" + goals.count + " mục tiêu hoàn thành" };
  }
}

/** Historical cards describe only recorded fields. No current-state fallback. */
function getHistoricalMetrics(history: HistoricalLandscape, id: FinancialWorldZoneId): Metric {
  const {snapshot,flow,budgets,netWorthChange}=history;
  const unavailable={value:"—",sub:"Chưa có dữ liệu lịch sử"};
  if(id==="goals")return {value:"—",sub:"Chưa lưu dữ liệu mục tiêu"};
  if(id==="cashflow")return flow?getFlowMetric(flow):unavailable;
  if(id==="budgets")return budgets?getBudgetMetric(budgets,true):unavailable;
  if(!snapshot)return unavailable;
  switch(id){
    case "overview":return {value:displayMoney(snapshot.netWorth),sub:"Tổng tài sản "+displayMoney(snapshot.totalAssets)+" · Nợ "+displayMoney(snapshot.totalDebt)+(netWorthChange===null?"":" · So với bản ghi tháng trước "+(netWorthChange>0?"+":"")+displayMoney(netWorthChange)),short:"Số dư đã ghi nhận · Không phải số dư hiện tại",warning:snapshot.netWorth<0};
    case "wallets":return {value:displayMoney(snapshot.cashAndWallets),sub:"Tổng ví & tài khoản, không tách thanh khoản",short:"Tổng ví & tài khoản"};
    case "savings":return {value:displayMoney(snapshot.savings),sub:"Số dư đã ghi nhận",short:"Số dư tích lũy"};
    case "investments":return {value:displayMoney(snapshot.investments+snapshot.forex),sub:"Bao gồm Forex đã ghi nhận",short:"Bao gồm Forex"};
    case "debts":return {value:displayMoney(snapshot.totalDebt),sub:"Dư nợ đã ghi nhận"};
  }
}

/** Unknown asset classes remain neutral in future mode. Do not pass a
 * fabricated balance sheet to the live renderer/labels. */
function getTwinMetric(frame:TwinFrame|null,id:FinancialWorldZoneId):Metric{
  if(!frame)return {value:"—",sub:"Chưa có kết quả mô phỏng"};
  switch(id){
    case "overview":return {value:displayMoney(frame.cash),sub:"Tiền khả dụng giả định · Không phải tài sản ròng",warning:frame.cash<0};
    case "wallets":return {value:displayMoney(frame.reserve),sub:frame.reserveCoverage===null?"Không đặt mức dự phòng":"Phủ "+Math.round(frame.reserveCoverage*100)+"% mức dự phòng giả định",warning:frame.reserveCoverage!==null&&frame.reserveCoverage<1};
    case "cashflow":return {value:frame.delta===null?"—":displayMoney(frame.delta),sub:"Thay đổi tiền so với tháng mô phỏng trước",warning:frame.delta!==null&&frame.delta<0,positive:frame.delta!==null&&frame.delta>0};
    case "goals":return {value:frame.goalsFunded+"/"+frame.goalsDue,sub:"Đủ vốn / đến hạn trong mô phỏng · Thiếu "+displayMoney(frame.goalShortfall),warning:frame.goalShortfall>0};
    default:return {value:"—",sub:"P11 chưa mô hình hóa khu vực này"};
  }
}
const twinZoneNames:Partial<Record<FinancialWorldZoneId,string>>={overview:"Tiền mô phỏng",wallets:"Mức dự phòng",cashflow:"Biến động tiền",goals:"Vốn mục tiêu"};

const daylightIcons = { dawn: Sunrise, day: Sun, dusk: Sunset, night: Moon };

const regionIcons = { overview: Layers, wallets: Wallet, savings: PiggyBank, investments: TrendingUp, cashflow: Waves, budgets: House, debts: Link2, goals: Flag };

const buttonClass = "min-h-11 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 text-xs font-bold text-[var(--finance-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]";

export function FinancialLandscapeView({ state, period, hidden, selected, onSelect: selectZone, onToggle, onRefresh, motionEnabled, onToggleMotion, weatherEnabled = true, onToggleWeather, citizensEnabled = true, onToggleCitizens, transportEnabled = true, onToggleTransport, wildlifeEnabled = true, onToggleWildlife, daylightMode = "auto", daylightMinute = DAYLIGHT_NOON, onDaylightMode, qualityMode = "auto", onQualityMode, historicalMonth = null, futureMonth = false, refreshing = false }: {
  state: LoadState;
  period: string;
  hidden: boolean;
  selected: FinancialWorldZoneId;
  onSelect: (id: FinancialWorldZoneId) => void;
  onToggle: () => void;
  onRefresh: () => void;
  motionEnabled: boolean;
  onToggleMotion: () => void;
  weatherEnabled?: boolean;
  onToggleWeather?: () => void;
  citizensEnabled?: boolean;
  onToggleCitizens?: () => void;
  transportEnabled?: boolean;
  onToggleTransport?: () => void;
  wildlifeEnabled?: boolean;
  onToggleWildlife?: () => void;
  daylightMode?: LandscapeDaylightMode;
  daylightMinute?: number;
  onDaylightMode?: (mode:LandscapeDaylightMode)=>void;
  qualityMode?: LandscapeQualityMode;
  onQualityMode?: (mode:LandscapeQualityMode)=>void;
  historicalMonth?: string | null;
  futureMonth?: boolean;
  refreshing?: boolean;
}) {
  const twin=useDigitalTwin();
  // Keep the DOM ref local to the component. The hook returns only render-safe state.
  const stageRef = useRef<HTMLDivElement>(null);
  const running = useLandscapeMotion(motionEnabled, stageRef);
  const [prefer3D, setPrefer3D] = useState(true);
  const [touchEnabled,setTouchEnabled]=useState(false);
  const [webglStatus, setWebglStatus] = useState<WebGLStatus>("loading");
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({ action: "reset", sequence: 0 });
  const active3D = prefer3D && webglStatus === "ready";
  const [tourStep, setTourStep] = useState<number | null>(null);
  const tourAllowed = canRunLandscapeTour({ active3D, running:running&&qualityMode!=="economy", ready: state.kind === "ready" || state.kind === "historical" && !futureMonth });
  const stopTour = () => setTourStep(null);
  const sendCamera = (action: CameraCommandAction, zone?: FinancialWorldZoneId) => {
    stopTour();
    if (action === "reset") selectZone("overview");
    setCameraCommand((previous) => ({ action, zone, sequence: previous.sequence + 1 }));
  };
  const onSelect = (id: FinancialWorldZoneId) => {
    selectZone(id);
    stopTour();
    if (active3D) sendCamera("focus", id);
  };
  const toggleTour = () => {
    if (tourStep !== null) { stopTour(); return; }
    if (!tourAllowed) return;
    setTourStep(0);
    selectZone(LANDSCAPE_TOUR_ZONES[0]);
    setCameraCommand(previous => ({ action: "focus", zone: LANDSCAPE_TOUR_ZONES[0], sequence: previous.sequence + 1 }));
  };
  // One cancellable timer per step, only while visible and motion is allowed.
  // Tour is explicitly started by the user and never loops automatically.
  useEffect(() => {
    if (tourStep === null || !tourAllowed) return;
    const timeout = window.setTimeout(() => {
      if (document.visibilityState !== "visible" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const next = nextLandscapeTourStep(tourStep);
      setTourStep(next);
      const zone = next === null ? "overview" : LANDSCAPE_TOUR_ZONES[next];
      selectZone(zone);
      setCameraCommand(previous => ({ action: next === null ? "reset" : "focus", zone, sequence: previous.sequence + 1 }));
    }, LANDSCAPE_TOUR_DWELL_MS);
    return () => window.clearTimeout(timeout);
  }, [tourStep, tourAllowed, selectZone]);
  const resetTilt = () => {
    stageRef.current?.style.removeProperty("--landscape-tilt-x");
    stageRef.current?.style.removeProperty("--landscape-tilt-y");
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (active3D || !running || qualityMode==="economy" || event.pointerType !== "mouse" || !window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    // The outer stage does not move, so the measured bounds stay stable.
    // Native CSS transform of the inner plane; no animation-frame loop or React render.
    const tilt = getLandscapeTilt(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
    event.currentTarget.style.setProperty("--landscape-tilt-x", tilt.x.toFixed(2) + "deg");
    event.currentTarget.style.setProperty("--landscape-tilt-y", tilt.y.toFixed(2) + "deg");
  };
  const data = state.kind === "ready" && historicalMonth === null ? state.data : null;
  const history = state.kind === "historical" ? state.history : null;
  const historical = historicalMonth !== null || history !== null;
  const active = getFinancialWorldZone(selected);
  const simulation=!historical&&!hidden&&Boolean(twin?.simulation);
  const twinFrame=simulation?twin?.frame??null:null;
  const upcoming=!historical&&!hidden&&!simulation?twin?.upcoming??null:null;
  const zoneLabel = (id:FinancialWorldZoneId) => simulation?twinZoneNames[id]??getFinancialWorldZone(id).label:historical && id==="wallets" ? "Ví & tài khoản" : getFinancialWorldZone(id).label;
  const visual = simulation ? twinFrame?safeTwinVisual(twinFrame,hidden):getLandscapeVisual(null,hidden) : historical ? getHistoricalLandscapeVisual(history,hidden) : getLandscapeVisual(data, hidden);
  const weather = simulation?getFinancialWeather(twinFrame?.delta??null,hidden,weatherEnabled):historical ? getFinancialWeather(history?.flow?.operatingNetCashFlow ?? null, hidden, weatherEnabled) : getFinancialWeather(data?.flow.operatingNetCashFlow ?? null, hidden, weatherEnabled);
  const snapshotText = simulation?"MÔ PHỎNG P11 · "+(twinFrame?.label??"Chưa có kết quả"):!historical ? "Tài sản hiện tại" : futureMonth ? "Tháng chưa đến" : hidden ? "Lịch sử · Đã ẩn số liệu" : history?.snapshot ? "Ghi nhận lúc "+new Intl.DateTimeFormat("vi-VN",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"}).format(new Date(history.snapshot.capturedAt)) : history ? "Chưa có bản ghi tháng này" : "Lịch sử theo tháng";
  const daylight=getLandscapeDaylight(daylightMinute);
  const DaylightIcon = daylightIcons[daylight.phase];
  // Recorded wallet totals do not identify the liquid portion.
  // Keep the 3D liquidity gauge neutral in history; only show the recorded share in text.
  const recordedWalletShare = !hidden && history?.snapshot && visual.savingShare !== null
    ? history.snapshot.cashAndWallets / history.snapshot.totalAssets
    : null;
  const shares = { wallets: historical ? recordedWalletShare : visual.liquidShare, savings: visual.savingShare, investments: visual.investmentShare };
  const visibleMetric = (id: FinancialWorldZoneId): Metric => {
    if (hidden) return { value: "••••••", sub: "Đã ẩn số liệu" };
    if (simulation)return getTwinMetric(twinFrame,id);
    if (futureMonth) return { value: "—", sub: "Tháng chưa đến" };
    if (history) return getHistoricalMetrics(history,id);
    if (!data) return { value: "—", sub: state.kind === "error" ? "Chưa tải được" : "Đang tải dữ liệu" };
    return getMetrics(data, id);
  };
  const activeMetric = visibleMetric(active.id);
  const twinInsight=!hidden?twinZoneExplanation(active.id,twinFrame,upcoming):null;

  return (
    <div data-financial-world="true" data-financial-landscape="true" data-landscape-version="p4" data-landscape-quality="p4.1" data-landscape-interaction="p4.2" data-landscape-weather-version="p5" data-landscape-history-version="p6" data-landscape-mobile-version="p8" data-landscape-audit-version="p9" data-landscape-citizens-version="p10.1" data-landscape-transport-version="p10.2" data-landscape-wildlife-version="p10.3" data-landscape-daylight-version="p10.4" data-landscape-weather-reactions-version="p10.5" data-landscape-polish-version="p10.6" data-landscape-time-mode={simulation?"simulation":historical ? "history" : "live"} data-p16-panel-open={twin?.open&&!hidden?"true":"false"} data-landscape-digital-twin-version="p16" className={styles.viewport}>
      <header className={styles.viewportHeader} data-landscape-scene-first-header="true">
        <h1 className={styles.sceneHeading + " text-base font-black text-[var(--finance-text)]"}><MapIcon size={17} aria-hidden="true" className="shrink-0 text-[var(--finance-primary)]" /> Bức tranh tài chính</h1>
        <div className={styles.viewportTools} aria-label="Công cụ bức tranh" role="group">
          {active3D && <button type="button" aria-label={tourStep === null ? "Tham quan 3D" : "Dừng tham quan"} data-landscape-tour="true" aria-pressed={tourStep !== null} disabled={!tourAllowed && tourStep === null} title={!tourAllowed && tourStep === null ? "Cần bật chuyển động và tải xong dữ liệu" : undefined} onClick={toggleTour} className={buttonClass + " " + styles.compactTool + " disabled:opacity-50"}>{tourStep === null ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}<span className={styles.toolCaption}>{tourStep === null ? "Tham quan" : "Dừng"}</span></button>}
          <details className={styles.viewDisclosure} data-landscape-view-controls="true">
            <summary aria-label="Điều khiển bức tranh" className={buttonClass + " " + styles.compactTool}><Settings2 size={17} aria-hidden="true" /><span className={styles.toolCaption}>Điều khiển</span></summary>
            <div className={styles.viewPanel} data-landscape-view-panel="true">
              <p className="text-xs font-bold text-[var(--finance-text)]">Điều khiển bức tranh</p>
              <div className={styles.viewGrid}>
                <button type="button" data-landscape-renderer-toggle="true" aria-pressed={active3D} onClick={() => { resetTilt(); stopTour(); setTouchEnabled(false); if (prefer3D && webglStatus !== "failed") setPrefer3D(false); else { setWebglStatus("loading"); setPrefer3D(true); } }} className={buttonClass + " inline-flex items-center gap-2"}><Box size={15} aria-hidden="true" />{active3D ? "3D đang bật" : prefer3D && webglStatus === "loading" ? "Đang tải 3D…" : "Bật 3D"}</button>
                {active3D && <button type="button" data-landscape-reset-camera="true" onClick={() => sendCamera("reset")} className={buttonClass + " inline-flex items-center gap-2"}><RotateCcw size={15} aria-hidden="true" /> Góc nhìn gốc</button>}
                <button type="button" aria-label="Chuyển động 3D" aria-pressed={motionEnabled} data-landscape-motion-toggle="true" onClick={() => { resetTilt(); stopTour(); onToggleMotion(); }} className={buttonClass + " inline-flex items-center gap-2"}>{motionEnabled ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}{motionEnabled ? "Tắt chuyển động" : "Bật chuyển động"}</button>
                <button type="button" onClick={()=>{twin?.close();onToggle();}} aria-pressed={hidden} aria-label={hidden ? "Hiện số liệu" : "Ẩn số liệu"} className={buttonClass + " inline-flex items-center gap-2"}>{hidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}{hidden ? "Hiện số liệu" : "Ẩn số liệu"}</button>
                <button type="button" onClick={() => { stopTour(); onRefresh(); }} disabled={state.kind === "loading" || refreshing} className={buttonClass + " inline-flex items-center gap-2 disabled:opacity-50"}><RotateCcw size={15} aria-hidden="true" /> Làm mới</button>
              </div>
            </div>
          </details>
        </div>
        <p className={styles.sceneStatus + " flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--finance-text-secondary)]"}>{snapshotText} · {simulation?"Biến động tiền giả định":"Dòng tiền "+period}<span className={styles.weatherStatus} aria-live="polite" data-landscape-weather-label="true"><DaylightIcon size={13} aria-hidden="true" />{DAYLIGHT_PHASE_LABELS[daylight.phase]} · {LANDSCAPE_WEATHER_LABELS[weather]}</span></p>
      </header>
      {twin?.toolbar}
      {simulation&&<div data-p16-simulation-banner role="status" className="shrink-0 min-w-0 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-indigo-800"><div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5"><strong className="text-sm">{twinFrame?.city?TWIN_CITY_LABELS[twinFrame.city.level]:"Tương lai mô phỏng"} · {twinFrame?.label??"—"}</strong>{twinFrame?.city&&<span data-p16-city-level={twinFrame.city.level} className="rounded-lg bg-white/80 px-2 py-1 text-[11px] font-black">Cấp {twinFrame.city.level+1}/7</span>}</div>{twinFrame?.city&&<p className="mt-1 break-words text-xs font-bold">So với mốc đầu: {twinFrame.city.change>0?"+":""}{displayMoney(twinFrame.city.change)}</p>}<p className="mt-1 text-[11px] leading-snug">Đô thị tượng trưng cho biến động tiền khả dụng, không phải tài sản sở hữu. Mô phỏng độc lập.</p></div>}
      {(state.kind === "loading" || state.kind === "error") && <p role="status" className="rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-3 text-sm text-[var(--finance-text-secondary)]">{state.kind === "error" ? "Chưa tải được bức tranh tài chính. Kiểm tra kết nối và chọn Làm mới." : "Đang tải dữ liệu tài chính…"}</p>}
      {refreshing && (state.kind === "ready" || state.kind === "historical") && <p role="status" className="rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 text-xs text-[var(--finance-text-secondary)]">Đang đồng bộ · Hiển thị dữ liệu lần tải trước.</p>}
      <section aria-label="Bức tranh tài chính 3D" aria-busy={state.kind === "loading" || refreshing} className={styles.frame + " rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface-soft)] p-2 sm:p-3"}>
        <div className={styles.sceneSpace}>
        <div className={styles.stage} data-landscape-stage="true" data-p16-city-stage={visual.cityLevel??"none"} data-landscape-renderer={active3D ? "webgl" : "svg"} data-landscape-weather={weather} data-landscape-daylight={daylight.phase} data-landscape-touch-mode={touchEnabled&&active3D?"true":"false"} data-landscape-motion={running && !active3D && qualityMode!=="economy" ? "running" : "paused"} ref={stageRef} onPointerMove={onPointerMove} onPointerLeave={resetTilt} onPointerCancel={resetTilt}>
          <div className={styles.depthPlane}>
          <div className={styles.artFrame}>
            <FinancialLandscapeScene visual={visual} selected={selected} weather={weather} daylightMinute={daylightMinute} />
            {prefer3D && webglStatus !== "failed" && <FinancialLandscapeWebGL visual={visual} weather={weather} selected={selected} running={running} ready={active3D} command={cameraCommand} touchEnabled={touchEnabled&&active3D} citizensEnabled={citizensEnabled} transportEnabled={transportEnabled} wildlifeEnabled={wildlifeEnabled} daylightMinute={daylightMinute} qualityMode={qualityMode} onStatus={setWebglStatus} onSelect={onSelect} onInteract={stopTour} />}
          </div>
          <div role="group" aria-label="Chỉ số tài chính" className={styles.labels}>
            {FINANCIAL_WORLD_ZONES.map((zone) => {
              const metric = visibleMetric(zone.id);
              const RegionIcon = regionIcons[zone.id];
              const tone = metric.warning ? "warning" : metric.caution ? "caution" : metric.positive ? "positive" : "neutral";
              const share = !simulation&&(zone.id === "wallets" || zone.id === "savings" || zone.id === "investments") ? formatAssetShare(shares[zone.id]) : null;
              const upcomingCount=upcoming?.counts[zone.id]??0;
              return (
                <button key={zone.id} type="button" data-financial-world-zone={zone.id} aria-pressed={selected === zone.id} onClick={() => onSelect(zone.id)}
                  style={{ "--zone-x": zone.anchor.x / 10 + "%", "--zone-y": zone.anchor.y / 5.2 + "%" } as CSSProperties}
                  className={styles.label}>
                  <span className={styles.labelName}><RegionIcon size={14} aria-hidden="true" className={styles.regionIcon} />{zoneLabel(zone.id)}{upcomingCount>0&&<span data-p16-zone-events={zone.id} className="shrink-0 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-black text-blue-800" aria-label={upcomingCount+" sự kiện trong 30 ngày tới"}>{upcomingCount}</span>}</span>
                  <strong data-landscape-metric-tone={tone} className={styles.labelValue + (metric.warning ? " text-rose-600 dark:text-rose-400" : metric.caution ? " text-amber-700 dark:text-amber-400" : metric.positive ? " text-emerald-700 dark:text-emerald-400" : "")}>{metric.value}</strong>
                  <span className={styles.labelSub}>{metric.lines ? metric.lines.map((line) => <span className={styles.metricLine} key={line}>{line}</span>) : metric.short ?? metric.sub}</span>
                  {share !== null && <span data-landscape-share={zone.id} className={styles.share}>{share} tổng tài sản</span>}
                  {zone.id === "goals" && visual.goalProgress !== null && <span aria-hidden="true" className={styles.goalTrack}><span className={styles.goalFill} style={{ width: visual.goalProgress * 100 + "%" }} /></span>}
                </button>
              );
            })}
          </div>
          </div>
        {active3D && <div data-landscape-camera-controls="true" className={styles.cameraDock} aria-label="Điều khiển góc nhìn 3D">
          <details className={styles.cameraDisclosure} data-landscape-camera-disclosure="true">
            <summary className={buttonClass}><Compass size={16} aria-hidden="true" /> Góc nhìn</summary>
            <div className={styles.cameraButtons}>
              <button type="button" aria-label="Xoay trái" onClick={() => sendCamera("left")} className={buttonClass}><ChevronLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Xoay phải" onClick={() => sendCamera("right")} className={buttonClass}><ChevronRight size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Thu nhỏ" onClick={() => sendCamera("out")} className={buttonClass}><Minus size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Phóng to" onClick={() => sendCamera("in")} className={buttonClass}><Plus size={17} aria-hidden="true" /></button>
              <span className={styles.cameraHint}>Kéo để xoay · Ctrl + cuộn để phóng to</span>
            </div>
          </details>
          <button type="button" data-landscape-touch-toggle="true" aria-label="Điều khiển bằng cảm ứng" aria-pressed={touchEnabled} onClick={()=>{stopTour();setTouchEnabled(value=>!value);}} className={buttonClass+" "+styles.touchControl}><Hand size={17} aria-hidden="true"/><span>{touchEnabled?"Trở về cuộn trang":"Cảm ứng"}</span></button>
          {touchEnabled && <span className={styles.touchHint}>Kéo để xoay · Chụm để zoom · Tắt cảm ứng để cuộn trang.</span>}
        </div>}
        </div>
        </div>
        {prefer3D && webglStatus === "failed" && <p role="status" className="mt-2 text-center text-xs text-[var(--finance-text-secondary)]">Thiết bị chưa hỗ trợ 3D hoặc GPU không khả dụng. Đang dùng bức tranh 2.5D; số liệu không đổi.</p>}

      </section>
      <section data-landscape-detail="true" aria-label="Chi tiết vùng đang chọn" className={styles.detailBar + " rounded-2xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 sm:px-4"}>
        <div data-landscape-detail-copy="true" aria-live="polite" className={styles.detailText}>
          <p className="text-xs font-bold text-[var(--finance-text)]">{tourStep !== null && <span data-landscape-tour-progress="true" className="mr-2 text-[var(--finance-primary)]">Tham quan {tourStep + 1}/{LANDSCAPE_TOUR_ZONES.length}{!tourAllowed ? " (tạm dừng)" : ""}</span>}{zoneLabel(active.id)} <span className="font-normal text-[var(--finance-text-secondary)]">· {activeMetric.value}</span></p>
          <p className="mt-1 text-[11px] leading-4 text-[var(--finance-text-secondary)]">{activeMetric.sub}{hidden || futureMonth || simulation ? "" : historical ? (active.id === "cashflow" || active.id === "budgets" ? " · Theo kỳ đang xem" : history?.snapshot && active.id !== "goals" ? " · Dữ liệu đã ghi nhận theo tháng" : "") : " · "+active.description}</p>
          {twinInsight&&<p data-p16-zone-insight className="mt-1 text-xs font-semibold leading-snug text-[var(--finance-text)]">{twinInsight}</p>}
        </div>
        <div data-landscape-detail-actions="true" className={styles.detailActions}>
          <Link data-financial-world-open={active.id} href={active.href} prefetch={false} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--finance-border)] px-3 py-2 text-xs font-bold text-[var(--finance-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]">{simulation?"Mở dữ liệu thực tế":historical ? "Mở chức năng" : "Xem chi tiết"} <ArrowRight size={15} aria-hidden="true" /></Link>
          <details className={styles.legend}>
            <summary className={buttonClass}>Chú giải &amp; hiệu ứng</summary>
            <div className={styles.legendPanel}>
              {onQualityMode && <fieldset className={styles.effectPanel} data-landscape-quality-controls="true">
                <legend className={styles.effectHeading}>Chất lượng đồ họa</legend>
                <div className={styles.effectGrid}>{LANDSCAPE_QUALITY_MODES.map(mode=><button key={mode} type="button" className={buttonClass} aria-pressed={qualityMode===mode} data-landscape-quality-preset={mode} onClick={()=>{resetTilt();if(mode==="economy")stopTour();onQualityMode(mode);}}>{LANDSCAPE_QUALITY_LABELS[mode]}</button>)}</div>
                <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">Tự động theo thiết bị. Chất lượng cao vẫn giới hạn trên thiết bị gọn; Cân bằng giảm độ phân giải và dừng chuyển động khi không thao tác; Tiết kiệm giữ cảnh tĩnh, vẫn xem số liệu và điều khiển camera. Nếu tự giảm chất lượng do quá tải, giới hạn được giữ đến khi bật lại 3D.</p>
              </fieldset>}
              <p className="text-xs leading-5 text-[var(--finance-text-secondary)]">{simulation?"Trong mô phỏng, khu đô thị thay khu núi theo mức tăng/giảm tiền khả dụng so với mốc đầu; không biểu thị bất động sản. Mực hồ là mức phủ dự phòng, mục tiêu là vốn giả định; cây và ô đầu tư trung tính. Khi về hiện tại: ":""}Mực thước hồ, 10 vị trí cây và 10 ô đầu tư biểu diễn tỷ trọng trên tổng tài sản (cây/ô làm tròn theo từng 10%). Sông xanh: dòng tiền dương; cam: âm; trung tính: bằng 0 hoặc chưa có dữ liệu. Đèn: ngân sách vượt mức. Núi và địa hình chỉ minh họa. {active3D ? " Chọn vật thể bằng chuột hoặc nhãn để xem chi tiết." : " Di chuột trên máy tính để nghiêng nhẹ cảnh quan."} Chuyển động tự dừng khi khuất màn hình hoặc thiết bị yêu cầu giảm chuyển động.</p>
              <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">{simulation?"Trong mô phỏng, thời tiết theo biến động tiền từng tháng. Ở chế độ thực tế: ":""}Thời tiết chỉ minh họa dấu của dòng tiền hoạt động ròng trong kỳ: trời quang (nắng ban ngày, trăng và sao ban đêm) khi dương, có mây khi bằng 0, mưa nhẹ khi âm. Ánh sáng ngày/đêm độc lập với dòng tiền. Không phải điểm sức khỏe tài chính hoặc dự báo. Khi ẩn số liệu, chưa có dữ liệu hoặc tắt hiệu ứng, cảnh quan dùng thời tiết trung tính.</p>
              <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">Lịch sử sử dụng bản ghi số dư đã lưu. Thời điểm ghi nhận hiển thị theo giờ Việt Nam. Không phải số dư cuối tháng nếu chưa có lần chụp cuối tháng. Dòng tiền và ngân sách tính lại từ sổ hiện có của tháng đó. Ví & tài khoản là tổng ví, không phải thanh khoản; tiến độ mục tiêu, quỹ dự phòng và thanh khoản lịch sử chưa được lưu. Tháng chưa có bản ghi không sử dụng số dư hiện tại thay thế. Khi mở chức năng khác, số dư có thể là hiện tại. Quý/năm/khoảng tùy chỉnh vẫn hiển thị tài sản hiện tại và dòng tiền kỳ chọn.</p>
              <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">Thiết bị có màn hình nhỏ hoặc cảm ứng dùng đồ họa gọn. Khi tải vẽ kéo dài, độ phân giải và đổ bóng giảm tự động. Sau 8 giây không thao tác, chuyển động nền dừng cho đến khi bạn điều khiển cảnh hoặc tham quan. Nếu 3D gặp lỗi, bức tranh 2.5D vẫn giữ nguyên số liệu. Có thể bật lại 3D bằng nút ở đầu trang.</p>
              <fieldset className={styles.effectPanel} data-landscape-effects-panel="true">
                <legend className={styles.effectHeading}>Hiệu ứng cảnh quan</legend>
                <div className={styles.effectGrid}>
                  {onToggleCitizens && <button type="button" aria-label="Nhân vật trong cảnh 3D" aria-pressed={citizensEnabled} data-landscape-citizens-toggle="true" onClick={onToggleCitizens} className={buttonClass + " inline-flex items-center justify-center gap-2"}><Users size={15} aria-hidden="true" />{citizensEnabled ? "Ẩn nhân vật" : "Hiện nhân vật"}</button>}
                  {onToggleTransport && <button type="button" aria-label="Phương tiện trong cảnh 3D" aria-pressed={transportEnabled} data-landscape-transport-toggle="true" onClick={onToggleTransport} className={buttonClass + " inline-flex items-center justify-center gap-2"}><Car size={15} aria-hidden="true" />{transportEnabled ? "Ẩn phương tiện" : "Hiện phương tiện"}</button>}
                  {onToggleWildlife && <button type="button" aria-label="Động vật trong cảnh 3D" aria-pressed={wildlifeEnabled} data-landscape-wildlife-toggle="true" onClick={onToggleWildlife} className={buttonClass + " inline-flex items-center justify-center gap-2"}><Bird size={15} aria-hidden="true" />{wildlifeEnabled ? "Ẩn động vật" : "Hiện động vật"}</button>}
                  {onToggleWeather && <button type="button" aria-label="Thời tiết tài chính" aria-pressed={weatherEnabled} data-landscape-weather-toggle="true" onClick={onToggleWeather} className={buttonClass + " inline-flex items-center justify-center gap-2"}><CloudSun size={15} aria-hidden="true" />{weatherEnabled ? "Tắt thời tiết" : "Bật thời tiết"}</button>}
                </div>
                <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">Nhân vật, phương tiện và động vật là chi tiết trang trí: số lượng không biểu thị giao dịch, tài sản và không biểu thị sức khỏe tài chính. 2.5D không có các nhân vật này. Tắt phương tiện không ẩn đường đi.</p>
              <p data-landscape-weather-reactions-help="true" className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">Thời tiết phản ứng theo dấu dòng tiền: mưa có vòng gợn trên hồ, đường ẩm và ô che mưa; gió làm cây, cờ và mây lay động; trời quang tăng độ phản chiếu mặt nước. Đây là minh họa, không phải dự báo. Khi ẩn số liệu hoặc tắt thời tiết, mọi hiệu ứng theo dòng tiền trở về trung tính.</p>
              </fieldset>
              {onDaylightMode && <fieldset className={styles.daylightControls} data-landscape-daylight-controls="true">
                <legend className="text-xs font-semibold">Ánh sáng trong ngày</legend>
                <p className="text-xs leading-5 text-[var(--finance-text-secondary)]">Hiện tại: <strong data-landscape-daylight-label="true">{DAYLIGHT_PHASE_LABELS[daylight.phase]}</strong>. Tự động theo giờ trên thiết bị, không theo tháng đang xem và không biểu thị tình trạng tài chính.</p>
                <div className={styles.daylightModes}>{DAYLIGHT_MODES.map(mode=><button key={mode} type="button" className={buttonClass} aria-pressed={daylightMode===mode} data-landscape-daylight-mode={mode} onClick={()=>onDaylightMode(mode)}>{DAYLIGHT_MODE_LABELS[mode]}</button>)}</div>
              </fieldset>}
              <nav aria-label="Các chức năng tài chính" className="mt-2 flex flex-wrap gap-2">
                <Link href="/recurring" prefetch={false} className={buttonClass}>Định kỳ</Link>
                <Link href="/reports" prefetch={false} className={buttonClass}>Báo cáo</Link>
              </nav>
            </div>
          </details>
        </div>
      </section>
      {twin?.controls}
    </div>
  );
}

function LandscapeLoad({ userId, ownerId, start, end, budgetMonth, period, hidden, onToggle, motionEnabled, onToggleMotion, weatherEnabled, onToggleWeather, citizensEnabled, onToggleCitizens, transportEnabled, onToggleTransport, wildlifeEnabled, onToggleWildlife, daylightMode, daylightMinute, onDaylightMode, qualityMode, onQualityMode, historicalMonth, currentMonth, futureMonth }: {
  userId: string; ownerId: string; start: string; end: string; budgetMonth: string | null;
  period: string; hidden: boolean; onToggle: () => void;
  motionEnabled: boolean; onToggleMotion: () => void;
  weatherEnabled: boolean; onToggleWeather: () => void;
  citizensEnabled: boolean; onToggleCitizens: () => void;
  transportEnabled: boolean; onToggleTransport: () => void;
  wildlifeEnabled: boolean; onToggleWildlife: () => void;
  daylightMode: LandscapeDaylightMode; daylightMinute:number; onDaylightMode:(mode:LandscapeDaylightMode)=>void;
  qualityMode:LandscapeQualityMode; onQualityMode:(mode:LandscapeQualityMode)=>void;
  historicalMonth: string | null; currentMonth: string; futureMonth: boolean;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [selected, setSelected] = useState<FinancialWorldZoneId>(DEFAULT_FINANCIAL_WORLD_ZONE);
  const [generation, setGeneration] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled) {
        cancelled = true;
        setRefreshing(false);
        setState({ kind: "error" });
      }
    }, 20000);
    const request: Promise<LoadState> = historicalMonth !== null
      ? futureMonth
        ? Promise.resolve({ kind:"historical", history:emptyHistoricalLandscape(historicalMonth) })
        : loadHistoricalFinancialLandscape({userId,ownerId,month:historicalMonth,currentMonth}).then(history=>({kind:"historical",history}))
      : loadFinancialLandscape({ userId, ownerId, start, end, budgetMonth }).then(data=>({kind:"ready",data}));
    void request.then(
      (nextState) => { if (!cancelled) setState(nextState); },
      () => { if (!cancelled) setState({ kind: "error" }); },
    ).finally(() => {
      window.clearTimeout(timeout);
      if (!cancelled) setRefreshing(false);
    });
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [userId, ownerId, start, end, budgetMonth, generation, historicalMonth, currentMonth, futureMonth]);
  function refresh() {
    // The loader is keyed by user/workspace/period. Retain only the last
    // successful view in this same scope while fetching fresh authoritative data.
    setState((previous) => previous.kind === "error" ? { kind: "loading" } : previous);
    setRefreshing(true);
    setGeneration((value) => value + 1);
  }
  useRealtimeTable(["wallets", "savings", "saving_transactions", "transactions", "categories", "investments", "forex_accounts", "forex_cash_transactions", "debts", "goals", "budgets", "net_worth_snapshots"], refresh);
  const view=<FinancialLandscapeView state={state} period={period} hidden={hidden} selected={selected} onSelect={setSelected} onToggle={onToggle} onRefresh={refresh} refreshing={refreshing} motionEnabled={motionEnabled} onToggleMotion={onToggleMotion} weatherEnabled={weatherEnabled} onToggleWeather={onToggleWeather} citizensEnabled={citizensEnabled} onToggleCitizens={onToggleCitizens} transportEnabled={transportEnabled} onToggleTransport={onToggleTransport} wildlifeEnabled={wildlifeEnabled} onToggleWildlife={onToggleWildlife} daylightMode={daylightMode} daylightMinute={daylightMinute} onDaylightMode={onDaylightMode} qualityMode={qualityMode} onQualityMode={onQualityMode} historicalMonth={historicalMonth} futureMonth={futureMonth} />;
  if(historicalMonth!==null)return view;
  return <DigitalTwinWorkspace userId={userId} ownerId={ownerId} hidden={hidden} selected={selected}>{view}</DigitalTwinWorkspace>;
}

export default function FinancialWorldPage() {
  // This read-only scene is a viewing destination; keep the floating create menu
  // out of the artwork. Existing suppression hook restores it on navigation.
  useSuppressGlobalFabsWhileOpen(true);
  const { user } = useAuth();
  const { financeOwnerUserId, activeWorkspace, loading, error, refresh } = useHousehold();
  const { dateRange, filterMode, selectedMonth, filterLabel, setSelectedMonth } = useDateFilter();
  const immersive = useLandscapeImmersive();
  const currentMonth = formatLocalYearMonth();
  const timeMode = resolveLandscapeMonthMode(filterMode,selectedMonth,currentMonth);
  const historicalMonth = timeMode === "live" ? null : selectedMonth;
  const futureMonth = timeMode === "future";
  const [hidden, setHidden] = useState(false);
  // Page-level preference survives period and workspace remounts.
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [weatherEnabled, setWeatherEnabled] = useState(true);
  const [citizensEnabled,setCitizensEnabled]=useState(true);
  const toggleCitizens=()=>setCitizensEnabled(value=>!value);
  const [transportEnabled,setTransportEnabled]=useState(true);
  const toggleTransport=()=>setTransportEnabled(value=>!value);
  const [wildlifeEnabled,setWildlifeEnabled]=useState(true);
  const toggleWildlife=()=>setWildlifeEnabled(value=>!value);
  const [daylightMode,setDaylightMode]=useState<LandscapeDaylightMode>("auto");
  const daylightMinute=useLandscapeDaylight(daylightMode);
  const [qualityMode,setQualityMode]=useState<LandscapeQualityMode>("auto");
  const toggleWeather = () => setWeatherEnabled(value => !value);
  const toggleMotion = () => setMotionEnabled((value) => !value);
  const toggle = () => setHidden((value) => !value);
  const scopeReady = !loading && !error && Boolean(user?.id && financeOwnerUserId);
  // Stable presentation root and timeline across period changes and loading.
  // The existing keyed loader alone owns finance-scope and month isolation.
  return <div className={styles.timelineLayout} data-landscape-presentation="p7" data-landscape-immersive={immersive.active?"true":"false"}>
    <FinancialLandscapeTimeline currentMonth={currentMonth} selectedMonth={filterMode==="month"?selectedMonth:null} onSelectMonth={setSelectedMonth} disabled={!scopeReady} immersive={immersive.supported?{active:immersive.active,available:immersive.available,toggle:immersive.toggle}:undefined} immersiveButtonRef={immersive.attachButton} />
    {scopeReady && user?.id && financeOwnerUserId
      ? <LandscapeLoad key={JSON.stringify([user.id, financeOwnerUserId, activeWorkspace?.householdId, dateRange.startDate, dateRange.endDate, filterMode, timeMode, currentMonth])}
        userId={user.id} ownerId={financeOwnerUserId} start={dateRange.startDate} end={dateRange.endDate}
        budgetMonth={filterMode === "month" ? selectedMonth : null} period={filterLabel} hidden={hidden} onToggle={toggle} motionEnabled={motionEnabled} onToggleMotion={toggleMotion} weatherEnabled={weatherEnabled} onToggleWeather={toggleWeather} citizensEnabled={citizensEnabled} onToggleCitizens={toggleCitizens} transportEnabled={transportEnabled} onToggleTransport={toggleTransport} wildlifeEnabled={wildlifeEnabled} onToggleWildlife={toggleWildlife} daylightMode={daylightMode} daylightMinute={daylightMinute} onDaylightMode={setDaylightMode} qualityMode={qualityMode} onQualityMode={setQualityMode} historicalMonth={historicalMonth} currentMonth={currentMonth} futureMonth={futureMonth} />
      : <FinancialLandscapeView state={{ kind: error ? "error" : "loading" }} period={filterLabel} hidden={hidden} selected="overview" onSelect={() => {}} onToggle={toggle} onRefresh={() => { void refresh(); }} motionEnabled={motionEnabled} onToggleMotion={toggleMotion} weatherEnabled={weatherEnabled} onToggleWeather={toggleWeather} citizensEnabled={citizensEnabled} onToggleCitizens={toggleCitizens} transportEnabled={transportEnabled} onToggleTransport={toggleTransport} wildlifeEnabled={wildlifeEnabled} onToggleWildlife={toggleWildlife} daylightMode={daylightMode} daylightMinute={daylightMinute} onDaylightMode={setDaylightMode} qualityMode={qualityMode} onQualityMode={setQualityMode} historicalMonth={historicalMonth} futureMonth={futureMonth} />}
  </div>;
}
