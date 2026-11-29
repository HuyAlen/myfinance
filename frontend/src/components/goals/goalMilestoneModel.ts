/** Presentation-only milestones derived from the canonical goal funding amounts.
 * No persisted achievements, transaction changes or forecast calculations. */
export const GOAL_MILESTONE_PERCENTAGES = [25, 50, 75, 100] as const;
export type GoalMilestonePercent = (typeof GOAL_MILESTONE_PERCENTAGES)[number];

export type GoalMilestone = {
  percent: GoalMilestonePercent;
  reached: boolean;
  remaining: number;
};

export type GoalMilestoneModel =
  | { state: "unavailable" }
  | {
      state: "ready";
      milestones: GoalMilestone[];
      next: GoalMilestonePercent | null;
      complete: boolean;
    };

export function buildGoalMilestoneModel(
  targetAmount: number,
  currentAmount: number,
  ready: boolean,
): GoalMilestoneModel {
  if (!ready || !Number.isFinite(targetAmount) || targetAmount <= 0 ||
      !Number.isFinite(currentAmount) || currentAmount < 0) {
    return { state: "unavailable" };
  }
  const milestones = GOAL_MILESTONE_PERCENTAGES.map((percent) => {
    // Do not use the rounded progress percentage: 99.5% is not completion.
    const threshold = targetAmount * (percent / 100);
    const reached = currentAmount >= threshold;
    return {
      percent,
      reached,
      remaining: reached ? 0 : threshold - currentAmount,
    };
  });
  const next = milestones.find((item) => !item.reached)?.percent ?? null;
  return { state: "ready", milestones, next, complete: next === null };
}
