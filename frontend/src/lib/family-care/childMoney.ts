/** What the children's money costs and holds, read with the finance pages' own calculations. */
import { calculateBudgetSpending, calculateGoalFundingSnapshot } from "@/src/services/finance/financeCalculations";
import { childCategory, type ExpenseDoc, type ExpenseRow, type Fund } from "./expenses";
import type { ChildFinanceData } from "./useChildFinance";

export type BudgetRow = { categoryId: string; name: string; limit: number; spent: number; childPart: number; remaining: number; percent: number; over: boolean; near: boolean };
/** Budgets of the child category (of the mapped categories while none is chosen),
 * with the finance pages' own spend calculation. */
export function childBudgets(doc: ExpenseDoc, scope: string, data: ChildFinanceData, rows: readonly ExpenseRow[], months: readonly string[]): BudgetRow[] {
  const root = childCategory(doc, scope, data.categories);
  return (root ? [root] : doc.categories.filter(c => c.scope === scope)).flatMap(({ id }) => {
    const category = data.categories.find(c => c.id === id);
    const budgets = data.budgets.filter(b => b.categoryId === id && months.includes(b.month));
    if (!category || !budgets.length) return [];
    const readings = budgets.map(budget => calculateBudgetSpending({ budget, transactions: data.transactions, categories: data.categories }));
    const limit = readings.reduce((s, r) => s + r.limit, 0), spent = readings.reduce((s, r) => s + r.spent, 0);
    const childPart = rows.filter(r => r.status === "ok" && r.tx!.categoryId === id && budgets.some(b => r.tx!.date.startsWith(b.month))).reduce((s, r) => s + r.link.portion, 0);
    const near = readings.length === 1 && (readings[0].status === "near" || readings[0].status === "at-limit");
    return [{ categoryId: id, name: category.name, limit, spent, childPart, remaining: limit - spent, percent: limit > 0 ? Math.round(spent / limit * 100) : 0, over: spent > limit, near }];
  });
}

export function fundView(fund: Fund, data: ChildFinanceData) {
  if (fund.kind === "goal") {
    const goal = data.goals.find(g => g.id === fund.id);
    if (!goal) return null;
    return { name: goal.name, current: calculateGoalFundingSnapshot({ goal, transactions: data.transactions, savings: data.savings }).effectiveCurrentAmount, target: goal.targetAmount, href: "/goals" };
  }
  const saving = data.savings.find(s => s.id === fund.id);
  return saving ? { name: saving.name, current: saving.balance, target: saving.targetAmount ?? 0, href: "/savings" } : null;
}

/** How the Today card presents a period's split. A proportional bar is only honest
 *  when every part is zero or more and together they make up a positive total;
 *  refunds can break either, and then only the figures are shown. */
export function expenseSplit(total: number, parts: readonly number[]) {
  const empty = !total && parts.every(v => !v);
  const barred = total > 0 && parts.every(v => v >= 0) && Math.abs(parts.reduce((n, v) => n + v, 0) - total) < 1;
  return { empty, barred };
}
