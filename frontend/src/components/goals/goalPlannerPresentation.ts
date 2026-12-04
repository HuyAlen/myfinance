/** P11 presentation follows the existing GoalsPage design, not a separate theme.
 * Keep the original goal CRUD/layout untouched. Copy the canonical surface,
 * palette, typography, shadow and spacing contracts; adapt width for mobile.
 */
export const GOAL_PLANNER_STYLE = {
  "hero": "min-w-0 overflow-hidden rounded-3xl border border-[#DCE6EF] bg-white shadow-[0_8px_24px_rgba(54,83,107,0.07)] sm:rounded-4xl",
  "heroInner": "bg-linear-to-br from-white via-[#F8FBFF] to-[#F1F7FC] px-3.5 py-4 sm:px-6 sm:py-6",
  "panel": "min-w-0 rounded-3xl border border-[#DCE6EF] bg-white p-3.5 shadow-[0_6px_18px_rgba(54,83,107,0.06)] sm:rounded-4xl sm:p-6",
  "card": "min-w-0 rounded-2xl border border-[#DCE6EF] bg-white p-3 shadow-[0_5px_16px_rgba(54,83,107,0.06)] sm:rounded-3xl sm:p-4",
  "inset": "rounded-xl border border-[#DCE6EF] bg-[#F7FAFE] p-2.5 sm:rounded-2xl sm:p-3",
  "metrics": "min-w-0 rounded-xl bg-[#F6F9FC] p-2.5 sm:rounded-2xl sm:p-3",
  "eyebrow": "text-[10px] font-black uppercase tracking-[0.15em] text-[#8CA0B3]",
  "title": "min-w-0 text-base font-black leading-tight text-[#36536B] sm:text-lg",
  "primary": "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#2F80ED] px-3 py-2.5 text-xs font-bold text-white shadow-[0_6px_16px_rgba(47,128,237,0.20)] transition hover:bg-[#2676DE] active:scale-[.98] disabled:opacity-50 sm:rounded-2xl sm:px-5 sm:py-3 sm:text-sm",
  "secondary": "min-h-11 rounded-xl border border-[#DCE6EF] bg-white px-2.5 py-2 text-xs font-bold text-[#61788F] transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50 sm:px-4 sm:text-sm",
  "field": "min-h-11 w-full min-w-0 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-base text-[#36536B] outline-none transition-colors focus:border-blue-400 focus:bg-white sm:px-4 sm:text-sm",
  "grid": "mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:gap-3 xl:grid-cols-4"
} as const;
export const GOAL_PLANNER_TONES = {
  "blue": "border-[#CFE1F4] bg-[#F3F8FE] text-[#2F80ED]",
  "emerald": "border-emerald-200 bg-[#F1FBF7] text-emerald-700",
  "rose": "border-rose-200 bg-[#FFF5F6] text-rose-700",
  "indigo": "border-indigo-200 bg-[#F5F6FF] text-indigo-700"
} as const;
export type GoalPlannerTone = keyof typeof GOAL_PLANNER_TONES;
