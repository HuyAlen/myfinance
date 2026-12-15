import type { Category, ForexCashTransaction, Transaction } from "@/src/types/finance";
import { buildMonthlyFinanceFlowSnapshots, type FinanceFlowSnapshot, type SavingAllocationMovement } from "@/src/services/finance/financeCalculations";

function buildMonthlyReportRow(monthKey: string, flow: FinanceFlowSnapshot) {
  const rowYear = monthKey.slice(0, 4);
  const rowMonth = monthKey.slice(5, 7);
  return {
    key: monthKey,
    month: "T" + Number(rowMonth),
    periodLabel: "T" + Number(rowMonth) + "/" + rowYear,
    // Existing financial semantics, retained for Income/Expense reports.
    thu: flow.income / 1e6,
    chi: flow.realExpense / 1e6,
    tietKiem: flow.savingAllocation / 1e6,
    dauTu: flow.investmentAllocation / 1e6,
    tichLuy: flow.futureAllocation / 1e6,
    dongTienRong: flow.netCashFlow / 1e6,
    income: flow.income,
    expense: flow.realExpense,
    savingAllocation: flow.savingAllocation,
    investmentAllocation: flow.investmentAllocation,
    futureAllocation: flow.futureAllocation,
    cashFlow: flow.netCashFlow,
    // DASHBOARD-CASHFLOW-SEMANTICS-2 primary operating semantics.
    operatingCashIn: flow.operatingCashIn / 1e6,
    operatingCashOut: flow.operatingCashOut / 1e6,
    operatingNetCashFlow: flow.operatingNetCashFlow / 1e6,
    operatingCashInRaw: flow.operatingCashIn,
    operatingCashOutRaw: flow.operatingCashOut,
    operatingNetCashFlowRaw: flow.operatingNetCashFlow,
    capitalMovementIn: flow.capitalMovementIn / 1e6,
    capitalMovementOut: flow.capitalMovementOut / 1e6,
    netCapitalMovement: flow.netCapitalMovement / 1e6,
    capitalMovementInRaw: flow.capitalMovementIn,
    capitalMovementOutRaw: flow.capitalMovementOut,
    netCapitalMovementRaw: flow.netCapitalMovement,
    // CASH-MOVEMENT-SSOT-1 liquidity semantics retained for reconciliation.
    cashIn: flow.cashIn / 1e6,
    cashOut: flow.cashOut / 1e6,
    netCashMovement: flow.netCashMovement / 1e6,
    cashInRaw: flow.cashIn,
    cashOutRaw: flow.cashOut,
    netCashMovementRaw: flow.netCashMovement,
  };
}

export function buildMonthlyReportRows(
  monthKeys: readonly string[],
  transactions: Transaction[],
  categories: Category[],
  savingMovements: SavingAllocationMovement[],
  forexCashTransactions: ForexCashTransaction[],
) {
  const flows = buildMonthlyFinanceFlowSnapshots({ monthKeys, transactions, categories, savingMovements, forexCashTransactions });
  return monthKeys.map((key, index) => buildMonthlyReportRow(key, flows[index]));
}
