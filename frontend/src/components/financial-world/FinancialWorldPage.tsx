"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, LayoutGrid, List, Map as MapIcon } from "lucide-react";
import FinancialWorldBuilding from "./FinancialWorldBuilding";
import {
  DEFAULT_FINANCIAL_WORLD_ZONE,
  FINANCIAL_WORLD_ZONES,
  getFinancialWorldZone,
  type FinancialWorldZoneId,
} from "./financialWorldZones";

export default function FinancialWorldPage() {
  const [view, setView] = useState<"world" | "list">("world");
  const [selected, setSelected] = useState<FinancialWorldZoneId>(DEFAULT_FINANCIAL_WORLD_ZONE);
  const active = getFinancialWorldZone(selected);
  const switchStyle = "flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]";
  const switchTone = (current: boolean) => current ? " border-[var(--finance-primary)] bg-[var(--finance-surface-muted)] text-[var(--finance-text)]" : " border-[var(--finance-border)] bg-[var(--finance-surface)] text-[var(--finance-text-secondary)]";

  return (
    <div data-financial-world="true" className="min-w-0 space-y-4 pb-24 sm:space-y-5 md:pb-0">
      <section className="min-w-0 rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-4 sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--finance-surface-muted)] text-[var(--finance-primary)]">
            <MapIcon aria-hidden="true" size={22} />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-black text-[var(--finance-text)] sm:text-2xl">Thế giới tài chính</h1>
            <p className="mt-1 text-xs leading-5 text-[var(--finance-text-secondary)] sm:text-sm">Chọn một khu vực để mở công cụ quản lý tài chính tương ứng.</p>
          </div>
        </div>
        <div role="group" aria-label="Chế độ khám phá" className="mt-4 grid max-w-sm grid-cols-2 gap-2">
          <button type="button" aria-pressed={view === "world"} onClick={() => setView("world")} className={switchStyle + switchTone(view === "world")}>
            <LayoutGrid size={16} aria-hidden="true" /> Không gian 3D
          </button>
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")} className={switchStyle + switchTone(view === "list")}>
            <List size={16} aria-hidden="true" /> Danh sách
          </button>
        </div>
      </section>

      {view === "world" ? (
        <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(230px,0.36fr)]">
          <section aria-label="Các khu vực trong thế giới tài chính" className="min-w-0 rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface-soft)] p-3 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
              <h2 className="text-sm font-bold text-[var(--finance-text)]">Bản đồ khu vực</h2>
              <span className="text-[11px] text-[var(--finance-text-secondary)]">6 khu vực</span>
            </div>
            <div role="group" aria-label="Chọn khu vực" className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
              {FINANCIAL_WORLD_ZONES.map((zone) => (
                <button key={zone.id} type="button" data-financial-world-zone={zone.id} aria-pressed={selected === zone.id} onClick={() => setSelected(zone.id)} className={"group flex min-h-11 min-w-0 flex-col items-center gap-1 rounded-2xl border p-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)] sm:p-3" + (selected === zone.id ? " border-[var(--finance-primary)] bg-[var(--finance-surface)] ring-1 ring-inset ring-[var(--finance-primary)]" : " border-[var(--finance-border)] bg-[var(--finance-surface)]")}>
                  <FinancialWorldBuilding zone={zone} />
                  <span className="text-xs font-bold leading-4 text-[var(--finance-text)] sm:text-sm">{zone.label}</span>
                  <span className="text-[10px] leading-4 text-[var(--finance-text-secondary)]">{selected === zone.id ? "Đang chọn" : "Khám phá"}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-4 text-[var(--finance-text-secondary)]">Công trình chỉ mang tính minh họa. Kích thước và màu sắc không thể hiện số dư, lợi nhuận hay mức độ an toàn.</p>
          </section>
          <section className="min-w-0 self-start rounded-3xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-4 sm:p-5" aria-label="Khu vực đang chọn">
            <div aria-live="polite">
              <p className="text-[11px] font-bold text-[var(--finance-text-secondary)]">Khu vực đang chọn</p>
              <h2 className="mt-1 text-lg font-black text-[var(--finance-text)]">{active.label}</h2>
              <p className="mt-2 text-xs leading-5 text-[var(--finance-text-secondary)]">{active.description}</p>
            </div>
            <Link data-financial-world-open={active.id} href={active.href} prefetch={false} className="mt-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-3 py-2 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]">
              Mở khu vực <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>
        </div>
      ) : (
        <section aria-label="Danh sách khu vực" className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {FINANCIAL_WORLD_ZONES.map((zone) => (
            <Link key={zone.id} data-financial-world-list-link={zone.id} href={zone.href} prefetch={false} className="flex min-h-11 min-w-0 items-center gap-3 rounded-2xl border border-[var(--finance-border)] bg-[var(--finance-surface)] p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]">
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <strong className="text-sm text-[var(--finance-text)]">{zone.label}</strong>
                <span className="text-xs leading-5 text-[var(--finance-text-secondary)]">{zone.description}</span>
              </span>
              <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-[var(--finance-primary)]" />
            </Link>
          ))}
        </section>
      )}
      <p className="text-[11px] leading-5 text-[var(--finance-text-secondary)]">Đây là không gian điều hướng. Số liệu và thao tác tài chính vẫn được quản lý tại từng chức năng gốc.</p>
    </div>
  );
}
