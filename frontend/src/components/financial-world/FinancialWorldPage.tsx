"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Map as MapIcon, Pause, Play, RotateCcw, Box, Minus, Plus, ChevronLeft, ChevronRight, Layers, Wallet, PiggyBank, TrendingUp, Waves, House, Link2, Flag, Sun, Cloud, CloudRain, CloudSun } from "lucide-react";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { useHousehold } from "@/src/components/household/HouseholdProvider";
import { useDateFilter } from "@/src/components/layout/DateFilterProvider";
import { useRealtimeTable } from "@/src/components/realtime/RealtimeProvider";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { loadFinancialLandscape } from "./loadFinancialLandscape";
import type { FinancialLandscape } from "./financialLandscapeModel";
import FinancialLandscapeScene from "./FinancialLandscapeScene";
import { formatAssetShare, getLandscapeVisual } from "./financialLandscapeVisual";
import { getFinancialWeather, LANDSCAPE_WEATHER_LABELS } from "./financialLandscapeWeather";
import styles from "./FinancialLandscape.module.css";
import { useLandscapeMotion } from "./useLandscapeMotion";
import { getLandscapeTilt } from "./landscapeMotion";
import FinancialLandscapeWebGL, { type CameraCommand, type WebGLStatus } from "./FinancialLandscapeWebGL";
import type { CameraCommandAction } from "./landscape3DCamera";
import { LANDSCAPE_TOUR_ZONES, LANDSCAPE_TOUR_DWELL_MS, canRunLandscapeTour, nextLandscapeTourStep } from "./landscapeTour";
import { DEFAULT_FINANCIAL_WORLD_ZONE, FINANCIAL_WORLD_ZONES, getFinancialWorldZone, type FinancialWorldZoneId } from "./financialWorldZones";

type LoadState = { kind: "loading" | "error" } | { kind: "ready"; data: FinancialLandscape };

type Metric = { value: string; sub: string; short?: string; warning?: boolean };

function getMetrics(data: FinancialLandscape, id: FinancialWorldZoneId): Metric {
  const { balance, flow, goals, budgets } = data;
  switch (id) {
    case "overview": return { value: formatVND(balance.netWorth), sub: "Tổng tài sản " + formatVND(balance.totalAssets), warning: balance.netWorth < 0 };
    case "wallets": return { value: formatVND(balance.liquidAssets), sub: "Ví, ngân hàng, ví điện tử", short: "Tiền khả dụng" };
    case "savings": return { value: formatVND(balance.savings), sub: "Quỹ dự phòng " + formatVND(data.emergencyFund) };
    case "investments": return { value: formatVND(balance.investments + balance.forex), sub: data.forexFallbackCount > 0 ? "Forex: có tài khoản tạm tính theo vốn nạp ròng" : "Bao gồm Forex", short: data.forexFallbackCount > 0 ? "Forex · có giá trị ước tính" : "Bao gồm Forex" };
    case "cashflow": return { value: formatVND(flow.operatingNetCashFlow), sub: "Thu " + formatVND(flow.income) + " · Chi " + formatVND(flow.realExpense), warning: flow.operatingNetCashFlow < 0 };
    case "budgets": return budgets === null
      ? { value: "Chọn kỳ tháng", sub: "Hạn mức tính theo tháng" }
      : budgets.count === 0
        ? { value: "Chưa lập ngân sách", sub: "Không có hạn mức trong tháng" }
        : { value: budgets.over + "/" + budgets.count + " vượt mức", sub: budgets.atLimit + " chạm mức · " + budgets.near + " gần mức", warning: budgets.over > 0 || budgets.atLimit > 0 || budgets.near > 0 };
    case "debts": return { value: formatVND(balance.totalDebt), sub: balance.totalAssets > 0 ? "Tỷ lệ nợ/tài sản " + balance.debtRatio + "%" : "Chưa xác định tỷ lệ nợ/tài sản" };
    case "goals": return goals.progress === null
      ? { value: "Chưa có mục tiêu", sub: "Thêm mục tiêu tích lũy" }
      : { value: goals.progress + "%", sub: goals.completed + "/" + goals.count + " mục tiêu hoàn thành" };
  }
}

const weatherIcons = { neutral: CloudSun, sunny: Sun, cloudy: Cloud, rain: CloudRain };

const regionIcons = { overview: Layers, wallets: Wallet, savings: PiggyBank, investments: TrendingUp, cashflow: Waves, budgets: House, debts: Link2, goals: Flag };

const buttonClass = "min-h-11 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 text-xs font-bold text-[var(--finance-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]";

export function FinancialLandscapeView({ state, period, hidden, selected, onSelect: selectZone, onToggle, onRefresh, motionEnabled, onToggleMotion, weatherEnabled = true, onToggleWeather }: {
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
}) {
  // Keep the DOM ref local to the component. The hook returns only render-safe state.
  const stageRef = useRef<HTMLDivElement>(null);
  const running = useLandscapeMotion(motionEnabled, stageRef);
  const [prefer3D, setPrefer3D] = useState(true);
  const [webglStatus, setWebglStatus] = useState<WebGLStatus>("loading");
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({ action: "reset", sequence: 0 });
  const active3D = prefer3D && webglStatus === "ready";
  const [tourStep, setTourStep] = useState<number | null>(null);
  const tourAllowed = canRunLandscapeTour({ active3D, running, ready: state.kind === "ready" });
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
    if (active3D || !running || event.pointerType !== "mouse" || !window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    // The outer stage does not move, so the measured bounds stay stable.
    // Native CSS transform of the inner plane; no animation-frame loop or React render.
    const tilt = getLandscapeTilt(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);
    event.currentTarget.style.setProperty("--landscape-tilt-x", tilt.x.toFixed(2) + "deg");
    event.currentTarget.style.setProperty("--landscape-tilt-y", tilt.y.toFixed(2) + "deg");
  };
  const data = state.kind === "ready" ? state.data : null;
  const active = getFinancialWorldZone(selected);
  const visual = getLandscapeVisual(data, hidden);
  const weather = getFinancialWeather(data?.flow.operatingNetCashFlow ?? null, hidden, weatherEnabled);
  const WeatherIcon = weatherIcons[weather];
  const shares = { wallets: visual.liquidShare, savings: visual.savingShare, investments: visual.investmentShare };
  const visibleMetric = (id: FinancialWorldZoneId): Metric => {
    if (hidden) return { value: "••••••", sub: "Đã ẩn số liệu" };
    if (!data) return { value: "—", sub: state.kind === "error" ? "Chưa tải được" : "Đang tải dữ liệu" };
    return getMetrics(data, id);
  };
  const activeMetric = visibleMetric(active.id);

  return (
    <div data-financial-world="true" data-financial-landscape="true" data-landscape-version="p4" data-landscape-quality="p4.1" data-landscape-interaction="p4.2" data-landscape-weather-version="p5" className={styles.viewport}>
      <header className={styles.viewportHeader + " flex flex-wrap items-center justify-between gap-2 px-1"}>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg font-black text-[var(--finance-text)]"><MapIcon size={18} aria-hidden="true" className="text-[var(--finance-primary)]" /> Bức tranh tài chính</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--finance-text-secondary)]">Tài sản hiện tại · Dòng tiền {period}<span className={styles.weatherStatus} aria-live="polite" data-landscape-weather-label="true"><WeatherIcon size={13} aria-hidden="true" />{LANDSCAPE_WEATHER_LABELS[weather]}</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" data-landscape-renderer-toggle="true" aria-pressed={active3D} onClick={() => { resetTilt(); stopTour(); if (prefer3D && webglStatus !== "failed") setPrefer3D(false); else { setWebglStatus("loading"); setPrefer3D(true); } }} className={buttonClass + " inline-flex items-center gap-2"}><Box size={15} aria-hidden="true" />{active3D ? "3D đang bật" : prefer3D && webglStatus === "loading" ? "Đang tải 3D…" : "Bật 3D"}</button>
          {active3D && <button type="button" data-landscape-tour="true" aria-pressed={tourStep !== null} disabled={!tourAllowed && tourStep === null} title={!tourAllowed && tourStep === null ? "Cần bật chuyển động và tải xong dữ liệu" : undefined} onClick={toggleTour} className={buttonClass + " inline-flex items-center gap-2 disabled:opacity-50"}>{tourStep === null ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}{tourStep === null ? "Tham quan 3D" : "Dừng tham quan"}</button>}
          {active3D && <button type="button" data-landscape-reset-camera="true" onClick={() => sendCamera("reset")} className={buttonClass + " inline-flex items-center gap-2"}><RotateCcw size={15} aria-hidden="true" /> Góc nhìn gốc</button>}
          <button type="button" aria-label="Chuyển động 3D" aria-pressed={motionEnabled} data-landscape-motion-toggle="true" onClick={() => { resetTilt(); stopTour(); onToggleMotion(); }} className={buttonClass + " inline-flex items-center gap-2"}>{motionEnabled ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}{motionEnabled ? "Tắt chuyển động" : "Bật chuyển động"}</button>
          <button type="button" onClick={onToggle} aria-pressed={hidden} aria-label={hidden ? "Hiện số liệu" : "Ẩn số liệu"} className={buttonClass + " inline-flex items-center gap-2"}>{hidden ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}{hidden ? "Hiện số liệu" : "Ẩn số liệu"}</button>
          <button type="button" onClick={() => { stopTour(); onRefresh(); }} disabled={state.kind === "loading"} className={buttonClass + " inline-flex items-center gap-2 disabled:opacity-50"}><RotateCcw size={15} aria-hidden="true" /> Làm mới</button>
        </div>
      </header>
      {state.kind !== "ready" && <p role="status" className="rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-3 text-sm text-[var(--finance-text-secondary)]">{state.kind === "error" ? "Chưa tải được bức tranh tài chính. Kiểm tra kết nối và chọn Làm mới." : "Đang tải dữ liệu tài chính…"}</p>}
      <section aria-label="Bức tranh tài chính 3D" aria-busy={state.kind === "loading"} className={styles.frame + " rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface-soft)] p-2 sm:p-3"}>
        <div className={styles.sceneSpace}>
        <div className={styles.stage} data-landscape-stage="true" data-landscape-renderer={active3D ? "webgl" : "svg"} data-landscape-weather={weather} data-landscape-motion={running && !active3D ? "running" : "paused"} ref={stageRef} onPointerMove={onPointerMove} onPointerLeave={resetTilt} onPointerCancel={resetTilt}>
          <div className={styles.depthPlane}>
          <div className={styles.artFrame}>
            <FinancialLandscapeScene visual={visual} selected={selected} weather={weather} />
            {prefer3D && webglStatus !== "failed" && <FinancialLandscapeWebGL visual={visual} weather={weather} selected={selected} running={running} ready={active3D} command={cameraCommand} onStatus={setWebglStatus} onSelect={onSelect} onInteract={stopTour} />}
          </div>
          <div role="group" aria-label="Chỉ số tài chính" className={styles.labels}>
            {FINANCIAL_WORLD_ZONES.map((zone) => {
              const metric = visibleMetric(zone.id);
              const RegionIcon = regionIcons[zone.id];
              const share = zone.id === "wallets" || zone.id === "savings" || zone.id === "investments" ? formatAssetShare(shares[zone.id]) : null;
              return (
                <button key={zone.id} type="button" data-financial-world-zone={zone.id} aria-pressed={selected === zone.id} onClick={() => onSelect(zone.id)}
                  style={{ "--zone-x": zone.anchor.x / 10 + "%", "--zone-y": zone.anchor.y / 5.2 + "%" } as CSSProperties}
                  className={styles.label}>
                  <span className={styles.labelName}><RegionIcon size={14} aria-hidden="true" className={styles.regionIcon} />{zone.label}</span>
                  <strong className={styles.labelValue + (metric.warning ? " text-rose-600 dark:text-rose-400" : "")}>{metric.value}</strong>
                  <span className={styles.labelSub}>{metric.short ?? metric.sub}</span>
                  {share !== null && <span data-landscape-share={zone.id} className={styles.share}>{share} tổng tài sản</span>}
                  {zone.id === "goals" && visual.goalProgress !== null && <span aria-hidden="true" className={styles.goalTrack}><span className={styles.goalFill} style={{ width: visual.goalProgress * 100 + "%" }} /></span>}
                </button>
              );
            })}
          </div>
          </div>
        {active3D && <div data-landscape-camera-controls="true" className={styles.cameraDock} aria-label="Điều khiển góc nhìn 3D">
          <button type="button" aria-label="Xoay trái" onClick={() => sendCamera("left")} className={buttonClass}><ChevronLeft size={17} aria-hidden="true" /></button>
          <button type="button" aria-label="Xoay phải" onClick={() => sendCamera("right")} className={buttonClass}><ChevronRight size={17} aria-hidden="true" /></button>
          <button type="button" aria-label="Thu nhỏ" onClick={() => sendCamera("out")} className={buttonClass}><Minus size={17} aria-hidden="true" /></button>
          <button type="button" aria-label="Phóng to" onClick={() => sendCamera("in")} className={buttonClass}><Plus size={17} aria-hidden="true" /></button>
          <span className={styles.cameraHint}>Kéo để xoay · Ctrl + cuộn để zoom</span>
        </div>}
        </div>
        </div>
        {prefer3D && webglStatus === "failed" && <p role="status" className="mt-2 text-center text-xs text-[var(--finance-text-secondary)]">Thiết bị chưa hỗ trợ 3D hoặc GPU không khả dụng. Đang dùng bức tranh 2.5D; số liệu không đổi.</p>}

      </section>
      <section aria-label="Chi tiết vùng đang chọn" className={styles.detailBar + " flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--finance-border)] bg-[var(--finance-surface)] px-3 py-2 sm:px-4"}>
        <div aria-live="polite" className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[var(--finance-text)]">{tourStep !== null && <span data-landscape-tour-progress="true" className="mr-2 text-[var(--finance-primary)]">Tham quan {tourStep + 1}/{LANDSCAPE_TOUR_ZONES.length}{!tourAllowed ? " (tạm dừng)" : ""}</span>}{active.label} <span className="font-normal text-[var(--finance-text-secondary)]">· {activeMetric.value}</span></p>
          <p className="mt-1 text-[11px] leading-4 text-[var(--finance-text-secondary)]">{activeMetric.sub} · {active.description}</p>
        </div>
        <div className={styles.detailActions}>
          <Link data-financial-world-open={active.id} href={active.href} prefetch={false} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--finance-border)] px-3 py-2 text-xs font-bold text-[var(--finance-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]">Xem chi tiết <ArrowRight size={15} aria-hidden="true" /></Link>
          <details className={styles.legend}>
            <summary className={buttonClass}>Chú giải</summary>
            <div className={styles.legendPanel}>
              <p className="text-xs leading-5 text-[var(--finance-text-secondary)]">Mực thước hồ, 10 vị trí cây và 10 ô đầu tư biểu diễn tỷ trọng trên tổng tài sản (cây/ô làm tròn theo từng 10%). Sông xanh: dòng tiền dương; cam: âm; trung tính: bằng 0 hoặc chưa có dữ liệu. Đèn: ngân sách vượt mức. Núi và địa hình chỉ minh họa. {active3D ? " Chọn vật thể bằng chuột hoặc nhãn để xem chi tiết." : " Di chuột trên máy tính để nghiêng nhẹ cảnh quan."} Chuyển động tự dừng khi khuất màn hình hoặc thiết bị yêu cầu giảm chuyển động.</p>
              <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">Thời tiết chỉ minh họa dấu của dòng tiền hoạt động ròng trong kỳ: nắng khi dương, có mây khi bằng 0, mưa nhẹ khi âm. Không phải điểm sức khỏe tài chính hoặc dự báo. Khi ẩn số liệu, chưa có dữ liệu hoặc tắt hiệu ứng, cảnh quan dùng thời tiết trung tính.</p>
              {onToggleWeather && <button type="button" aria-label="Thời tiết tài chính" aria-pressed={weatherEnabled} data-landscape-weather-toggle="true" onClick={onToggleWeather} className={buttonClass + " mt-2 inline-flex items-center gap-2"}><CloudSun size={15} aria-hidden="true" />{weatherEnabled ? "Tắt thời tiết" : "Bật thời tiết"}</button>}
              <nav aria-label="Các chức năng tài chính" className="mt-2 flex flex-wrap gap-2">
                <Link href="/recurring" prefetch={false} className={buttonClass}>Định kỳ</Link>
                <Link href="/reports" prefetch={false} className={buttonClass}>Báo cáo</Link>
              </nav>
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}

function LandscapeLoad({ userId, ownerId, start, end, budgetMonth, period, hidden, onToggle, motionEnabled, onToggleMotion, weatherEnabled, onToggleWeather }: {
  userId: string; ownerId: string; start: string; end: string; budgetMonth: string | null;
  period: string; hidden: boolean; onToggle: () => void;
  motionEnabled: boolean; onToggleMotion: () => void;
  weatherEnabled: boolean; onToggleWeather: () => void;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [selected, setSelected] = useState<FinancialWorldZoneId>(DEFAULT_FINANCIAL_WORLD_ZONE);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const timeout = window.setTimeout(() => {
      if (!cancelled) {
        cancelled = true;
        setState({ kind: "error" });
      }
    }, 20000);
    void loadFinancialLandscape({ userId, ownerId, start, end, budgetMonth }).then(
      (data) => { if (!cancelled) setState({ kind: "ready", data }); },
      () => { if (!cancelled) setState({ kind: "error" }); },
    ).finally(() => window.clearTimeout(timeout));
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [userId, ownerId, start, end, budgetMonth, generation]);
  function refresh() {
    setState({ kind: "loading" });
    setGeneration((value) => value + 1);
  }
  useRealtimeTable(["wallets", "savings", "saving_transactions", "transactions", "categories", "investments", "forex_accounts", "forex_cash_transactions", "debts", "goals", "budgets"], refresh);
  return <FinancialLandscapeView state={state} period={period} hidden={hidden} selected={selected} onSelect={setSelected} onToggle={onToggle} onRefresh={refresh} motionEnabled={motionEnabled} onToggleMotion={onToggleMotion} weatherEnabled={weatherEnabled} onToggleWeather={onToggleWeather} />;
}

export default function FinancialWorldPage() {
  const { user } = useAuth();
  const { financeOwnerUserId, activeWorkspace, loading, error, refresh } = useHousehold();
  const { dateRange, filterMode, selectedMonth, filterLabel } = useDateFilter();
  const [hidden, setHidden] = useState(false);
  // Page-level preference survives period and workspace remounts.
  const [motionEnabled, setMotionEnabled] = useState(true);
  const [weatherEnabled, setWeatherEnabled] = useState(true);
  const toggleWeather = () => setWeatherEnabled(value => !value);
  const toggleMotion = () => setMotionEnabled((value) => !value);
  const toggle = () => setHidden((value) => !value);
  if (loading || error || !user?.id || !financeOwnerUserId) {
    return <FinancialLandscapeView state={{ kind: error ? "error" : "loading" }} period={filterLabel} hidden={hidden} selected="overview" onSelect={() => {}} onToggle={toggle} onRefresh={() => { void refresh(); }} motionEnabled={motionEnabled} onToggleMotion={toggleMotion} weatherEnabled={weatherEnabled} onToggleWeather={toggleWeather} />;
  }
  // Remount on scope or period changes so a previous household or date range
  // can never be painted with the new scope's labels, even for one render.
  return <LandscapeLoad key={JSON.stringify([user.id, financeOwnerUserId, activeWorkspace?.householdId, dateRange.startDate, dateRange.endDate, filterMode])}
    userId={user.id} ownerId={financeOwnerUserId} start={dateRange.startDate} end={dateRange.endDate}
    budgetMonth={filterMode === "month" ? selectedMonth : null} period={filterLabel} hidden={hidden} onToggle={toggle} motionEnabled={motionEnabled} onToggleMotion={toggleMotion} weatherEnabled={weatherEnabled} onToggleWeather={toggleWeather} />;
}
