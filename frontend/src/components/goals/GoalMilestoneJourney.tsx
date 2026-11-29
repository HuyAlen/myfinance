"use client";

import { useState } from "react";
import { Check, Flag, Trophy } from "lucide-react";
import { formatVND } from "@/src/services/finance/financeCalculations";
import { buildGoalMilestoneModel, type GoalMilestonePercent } from "./goalMilestoneModel";

type Props = { targetAmount: number; currentAmount: number; ready: boolean };

export default function GoalMilestoneJourney({ targetAmount, currentAmount, ready }: Props) {
  const [selected, setSelected] = useState<GoalMilestonePercent | null>(null);
  const model = buildGoalMilestoneModel(targetAmount, currentAmount, ready);
  if (model.state === "unavailable") {
    return (
      <p data-goal-journey="unavailable" className="mt-3 rounded-xl border border-[var(--finance-border)] px-3 py-2 text-[11px] leading-4 text-[var(--finance-text-secondary)]">
        Chưa thể xác nhận cột mốc từ dữ liệu mục tiêu hiện tại.
      </p>
    );
  }

  const activePercent = selected ?? model.next ?? 100;
  const active = model.milestones.find((item) => item.percent === activePercent) ?? model.milestones[0];
  return (
    <section data-goal-journey="ready" className="mt-3 min-w-0 rounded-xl border border-[var(--finance-border)] bg-[var(--finance-surface-soft)] p-2.5 sm:mt-4 sm:p-3" aria-label="Cột mốc tích lũy">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 text-[11px] leading-4">
        <span className="font-bold text-[var(--finance-text)]">Hành trình mục tiêu</span>
        {model.complete ? (
          <span className="flex items-center gap-1 font-bold text-[var(--finance-goal-achieved-text)]">
            <Trophy aria-hidden="true" size={13} /> Đủ số tiền mục tiêu
          </span>
        ) : (
          <span className="font-semibold text-[var(--finance-text-secondary)]">Mốc tiếp theo: {model.next}%</span>
        )}
      </div>
      <div role="group" aria-label="Chọn cột mốc để xem chi tiết" className="mt-2 grid min-w-0 grid-cols-4 gap-1.5">
        {model.milestones.map((item) => (
          <button
            key={item.percent}
            type="button"
            data-goal-milestone={item.reached ? "reached" : "pending"}
            data-goal-milestone-selected={activePercent === item.percent ? "true" : "false"}
            aria-pressed={activePercent === item.percent}
            aria-label={`Mốc ${item.percent} phần trăm, ${item.reached ? "đã đạt" : "chưa đạt"}`}
            onClick={() => setSelected(item.percent)}
            className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg border px-1 py-1 text-[10px] font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--finance-primary)]"
          >
            <span data-goal-milestone-emblem="true" aria-hidden="true" className="flex size-5 items-center justify-center rounded-md">
              {item.reached ? <Check size={13} strokeWidth={2.5} /> : <Flag size={12} />}
            </span>
            <span>{item.percent}%</span>
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-2 break-words text-[11px] font-semibold leading-4 text-[var(--finance-text)]">
        Mốc {active.percent}%: {active.reached ? "Đã đạt theo số tiền hiện tại." : `Cần thêm ${formatVND(Math.ceil(active.remaining))} để đạt mốc.`}
      </p>
      <p className="mt-1 text-[10px] leading-4 text-[var(--finance-text-secondary)]">
        Tính theo số tiền thực tế, không theo % đã làm tròn; số tiền cần thêm làm tròn lên đồng. Mốc có thể thay đổi khi số dư thay đổi.
      </p>
    </section>
  );
}
