import { readCompleteRows } from "@/src/lib/finance/readCompleteRows";
import { supabase } from "@/src/lib/supabase";
import type { Database } from "@/src/lib/database.types";
import { getCachedFinanceOwnerUserId, getFinanceScopeRevision } from "@/src/services/finance/householdService";

import { buildDemoFinanceData } from "@/src/data/demoFinanceData";

import { inferCategoryPlanningGroup } from "@/src/services/finance/financeCalculations";
import {
  isInvestmentManagedTransaction,
} from "@/src/lib/transactions/transactionClassification";

import type {
  Budget,
  Category,
  CategoryPlanningGroup,
  FinancialGroup,
  Debt,
  Goal,
  Investment,
  NetWorthSnapshot,
  SavingAccount,
  ForexAccount,
  ForexCashTransaction,
  ForexBalanceSnapshot,
  ForexBalanceSnapshotSource,
  Transaction,
  Wallet,
} from "@/src/types/finance";

// ─── Local UI mode ────────────────────────────────────────────────────────────

const LOCAL_UI_MODE =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCAL_UI_MODE === "true";
const LOCAL_UI_USER_ID = "local-ui-user";

// ─── Auth helper ──────────────────────────────────────────────────────────────

// `supabase.auth.getUser()` re-verifies the session with a network round trip
// to the Auth server on every call. This file calls getAuthUserId() from ~40
// independent read/write functions, and the Dashboard alone fires close to a
// dozen of them in parallel on load — that used to mean a dozen redundant
// network requests just to look up the same user id AuthProvider already has
// cached. `getSession()` reads the already-verified session from local
// storage (refreshing the token in the background only if it's expired), so
// it resolves the same user id without a network round trip in the common
// case. Row-level security on every Supabase query still enforces the real
// access control, so this is not a security downgrade.
async function getAuthUserId(): Promise<string | null> {
  if (LOCAL_UI_MODE) return LOCAL_UI_USER_ID;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const authUserId = session?.user?.id ?? null;
  if (!authUserId) return null;

  // HOUSEHOLD-IDENTITY-1: HouseholdProvider resolves and primes the stable
  // finance-owner scope before finance pages mount. Unit/service consumers that
  // do not mount the provider retain the legacy single-user fallback.
  return getCachedFinanceOwnerUserId(authUserId) ?? authUserId;
}

const ERR_NO_AUTH = "Không có phiên đăng nhập. Vui lòng đăng nhập lại.";

// ─── NETWORTH-HISTORY-1 / FINANCE-DATA-2 backup contract ────────────────────

export const FINANCE_BACKUP_FORMAT = "myfinance-backup" as const;
export const FINANCE_BACKUP_VERSION = 4 as const;
export const FINANCE_BACKUP_V3_VERSION = 3 as const;
export const FINANCE_BACKUP_V2_VERSION = 2 as const;
export const FINANCE_BACKUP_V2_DOMAINS = [
  "wallets",
  "categories",
  "transactions",
  "debts",
  "goals",
  "budgets",
  "investments",
  "savings",
  "saving_transactions",
  "forex_accounts",
  "forex_cash_transactions",
] as const;
export const FINANCE_BACKUP_V3_DOMAINS = [
  ...FINANCE_BACKUP_V2_DOMAINS,
  "net_worth_snapshots",
] as const;
export const FINANCE_BACKUP_DOMAINS = [
  ...FINANCE_BACKUP_V3_DOMAINS,
  "forex_balance_snapshots",
] as const;

export type FinanceBackupDomain = (typeof FINANCE_BACKUP_DOMAINS)[number];
export type FinanceBackupV3Domain = (typeof FINANCE_BACKUP_V3_DOMAINS)[number];
export type FinanceBackupV2Domain = (typeof FINANCE_BACKUP_V2_DOMAINS)[number];
export type FinanceBackupRow = Record<string, unknown>;
export type FinanceBackupData = Record<FinanceBackupDomain, FinanceBackupRow[]>;
export type FinanceBackupV3Data = Record<
  FinanceBackupV3Domain,
  FinanceBackupRow[]
>;
export type FinanceBackupV2Data = Record<
  FinanceBackupV2Domain,
  FinanceBackupRow[]
>;

export type FinanceBackupV2 = {
  format: typeof FINANCE_BACKUP_FORMAT;
  version: typeof FINANCE_BACKUP_V2_VERSION;
  exported_at: string;
  data: FinanceBackupV2Data;
};

export type FinanceBackupV3 = {
  format: typeof FINANCE_BACKUP_FORMAT;
  version: typeof FINANCE_BACKUP_V3_VERSION;
  exported_at: string;
  data: FinanceBackupV3Data;
};

export type FinanceBackupV4 = {
  format: typeof FINANCE_BACKUP_FORMAT;
  version: typeof FINANCE_BACKUP_VERSION;
  exported_at: string;
  data: FinanceBackupData;
};

export type FinanceBackupValidationResult =
  | { ok: true; backup: FinanceBackupV4; sourceVersion: 2 | 3 | 4 }
  | { ok: false; error: string };

const LEGACY_BACKUP_KEYS = [
  "pf_wallets",
  "pf_categories",
  "pf_transactions",
  "pf_debts",
  "pf_goals",
  "pf_budgets",
  "pf_investments",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateBackupDomains(
  data: Record<string, unknown>,
  domains: readonly string[],
): string | null {
  for (const domain of domains) {
    const rows = data[domain];
    if (!Array.isArray(rows)) {
      return `Backup thiếu dữ liệu bắt buộc: ${domain}.`;
    }
    if (!rows.every(isRecord)) {
      return `Backup có dữ liệu không hợp lệ trong ${domain}.`;
    }
  }
  return null;
}

export function validateFinanceBackup(
  input: unknown,
): FinanceBackupValidationResult {
  if (!isRecord(input)) {
    return { ok: false, error: "File backup không hợp lệ." };
  }

  if (LEGACY_BACKUP_KEYS.some((key) => key in input)) {
    return {
      ok: false,
      error:
        "Đây là backup phiên bản cũ và không chứa đầy đủ Savings/Forex. Không thể khôi phục tự động để tránh mất dữ liệu.",
    };
  }

  if (input.format !== FINANCE_BACKUP_FORMAT) {
    return {
      ok: false,
      error: "File không phải backup MyFinance hợp lệ.",
    };
  }

  if (
    typeof input.exported_at !== "string" ||
    Number.isNaN(Date.parse(input.exported_at))
  ) {
    return {
      ok: false,
      error: "Backup thiếu thời điểm export hợp lệ.",
    };
  }

  if (!isRecord(input.data)) {
    return { ok: false, error: "Backup thiếu khối dữ liệu bắt buộc." };

  }
  const backupData = input.data;

  if (input.version !== 2 && input.version !== 3 && input.version !== 4) {
    return {
      ok: false,
      error: `Phiên bản backup không được hỗ trợ. Cần version ${FINANCE_BACKUP_VERSION} (V2/V3 vẫn có thể nâng cấp an toàn).`,
    };
  }

  const sourceVersion = input.version;
  const requiredDomains =
    sourceVersion === FINANCE_BACKUP_V2_VERSION
      ? FINANCE_BACKUP_V2_DOMAINS
      : sourceVersion === FINANCE_BACKUP_V3_VERSION
        ? FINANCE_BACKUP_V3_DOMAINS
        : FINANCE_BACKUP_DOMAINS;
  const domainError = validateBackupDomains(backupData, requiredDomains);
  if (domainError) return { ok: false, error: domainError };

  if (sourceVersion === FINANCE_BACKUP_V2_VERSION) {
    const normalizedData = Object.fromEntries(
      FINANCE_BACKUP_V2_DOMAINS.map((domain) => [domain, backupData[domain]]),
    ) as FinanceBackupV2Data;

    return {
      ok: true,
      sourceVersion,
      backup: {
        format: FINANCE_BACKUP_FORMAT,
        version: FINANCE_BACKUP_VERSION,
        exported_at: input.exported_at,
        data: {
          ...normalizedData,
          net_worth_snapshots: [],
          forex_balance_snapshots: [],
        },
      },
    };
  }

  if (sourceVersion === FINANCE_BACKUP_V3_VERSION) {
    const normalizedData = Object.fromEntries(
      FINANCE_BACKUP_V3_DOMAINS.map((domain) => [domain, backupData[domain]]),
    ) as FinanceBackupV3Data;

    return {
      ok: true,
      sourceVersion,
      backup: {
        format: FINANCE_BACKUP_FORMAT,
        version: FINANCE_BACKUP_VERSION,
        exported_at: input.exported_at,
        data: {
          ...normalizedData,
          forex_balance_snapshots: [],
        },
      },
    };
  }

  const normalizedData = Object.fromEntries(
    FINANCE_BACKUP_DOMAINS.map((domain) => [domain, backupData[domain]]),
  ) as FinanceBackupData;

  return {
    ok: true,
    sourceVersion,
    backup: {
      format: FINANCE_BACKUP_FORMAT,
      version: FINANCE_BACKUP_VERSION,
      exported_at: input.exported_at,
      data: normalizedData,
    },
  };
}

type FinanceRestoreCounts = Record<FinanceBackupDomain, number>;

const NET_WORTH_SOURCE_DOMAINS = [
  "wallets",
  "savings",
  "investments",
  "debts",
  "forex_accounts",
  "forex_cash_transactions",
] as const satisfies readonly FinanceBackupDomain[];

function financeBackupCounts(backup: FinanceBackupV4): FinanceRestoreCounts {
  return Object.fromEntries(
    FINANCE_BACKUP_DOMAINS.map((domain) => [domain, backup.data[domain].length]),
  ) as FinanceRestoreCounts;
}

function expectedVerifiedRestoreCounts(
  backup: FinanceBackupV4,
): FinanceRestoreCounts {
  const counts = financeBackupCounts(backup);
  if (
    counts.net_worth_snapshots === 0 &&
    NET_WORTH_SOURCE_DOMAINS.some((domain) => counts[domain] > 0)
  ) {
    counts.net_worth_snapshots = 1;
  }
  return counts;
}

function validateFinanceRestoreReceipt(
  input: unknown,
  backup: FinanceBackupV4,
): string | null {
  const invalidReceipt =
    "Máy chủ không xác nhận khôi phục đầy đủ. Hãy tải lại trang và kiểm tra dữ liệu trước khi thao tác tiếp.";

  if (!isRecord(input) || input.restored !== true || !isRecord(input.counts)) {
    return invalidReceipt;
  }

  if (
    input.source_version !== undefined &&
    input.source_version !== FINANCE_BACKUP_VERSION
  ) {
    return invalidReceipt;
  }

  if (input.verified !== undefined && input.verified !== true) {
    return invalidReceipt;
  }

  // SETTINGS-RECOVERY-INTEGRITY-1 keeps rollout backward compatible. The
  // existing V3 RPC reports source payload counts. The hardened RPC sets
  // verified=true and reports post-write counts, including the one truthful
  // Net Worth baseline created when a non-empty snapshot has no history.
  const expected =
    input.verified === true
      ? expectedVerifiedRestoreCounts(backup)
      : financeBackupCounts(backup);

  for (const domain of FINANCE_BACKUP_DOMAINS) {
    const count = input.counts[domain];
    if (
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count !== expected[domain]
    ) {
      return invalidReceipt;
    }
  }

  return null;
}

function mapFinanceBackupError(error: { code?: string; message: string }) {
  switch (error.code) {
    case "MFB01":
      return ERR_NO_AUTH;
    case "MFB02":
      return "File backup không hợp lệ hoặc không đầy đủ.";
    case "MFB03":
      return `Phiên bản backup không được hỗ trợ. Cần version ${FINANCE_BACKUP_VERSION} (V2/V3 vẫn có thể được nâng cấp khi restore).`;
    case "MFB04":
      return "Đây là backup phiên bản cũ và không chứa đầy đủ Savings/Forex. Không thể khôi phục tự động để tránh mất dữ liệu.";
    case "MFB05":
      return "Máy chủ không thể xác minh trạng thái sau khôi phục nên toàn bộ thay đổi đã được rollback.";
    case "MFB06":
      return "Bạn không phải chủ sở hữu không gian đang chọn, hoặc không gian đã thay đổi. Dữ liệu chưa bị tác động.";
    default:
      return error.message;
  }
}

/** Expected household IDs originate from the authenticated HouseholdProvider.
 * Only the server can authorize the final operation. An explicit invalid ID
 * is NEVER allowed to silently fall back to the unscoped legacy RPC.
 */
function assertExpectedBackupWorkspaceId(workspaceId: string | undefined): string | null {
  if (workspaceId === undefined) return null;
  const value = workspaceId.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Không thể xác minh ID không gian tài chính. Đã hủy thao tác.");
  }
  return value;
}

export async function exportFinanceBackup(expectedHouseholdId?: string): Promise<FinanceBackupV4> {
  if (LOCAL_UI_MODE) {
    throw new Error(
      "Backup cloud không khả dụng khi NEXT_PUBLIC_LOCAL_UI_MODE=true.",
    );
  }

  const scopedId = assertExpectedBackupWorkspaceId(expectedHouseholdId);
  const { data, error } = scopedId
    ? await supabase.rpc("export_finance_backup_scoped", { p_expected_household_id: scopedId })
    : await supabase.rpc("export_finance_backup");
  if (error) {
    console.error("[financeStorage] exportFinanceBackup:", error.message);
    throw new Error(mapFinanceBackupError(error));
  }

  const validation = validateFinanceBackup(data);
  if (!validation.ok) {
    console.error(
      "[financeStorage] exportFinanceBackup returned invalid payload:",
      validation.error,
    );
    throw new Error(validation.error);
  }

  if (validation.sourceVersion !== FINANCE_BACKUP_VERSION) {
    throw new Error("Máy chủ trả về backup cũ. Vui lòng áp dụng migration Forex Balance History Backup trước khi export.");
  }

  return validation.backup;
}

export async function restoreFinanceBackup(
  input: unknown,
  expectedHouseholdId?: string,
): Promise<{ error: string | null }> {
  if (LOCAL_UI_MODE) {
    return {
      error: "Khôi phục backup cloud không khả dụng trong Local UI Mode.",
    };
  }

  const validation = validateFinanceBackup(input);
  if (!validation.ok) return { error: validation.error };

  // V2/V3 are normalized client-side to a V4 envelope. Missing historical
  // collections stay empty: Net Worth may capture one truthful current baseline
  // server-side, while Forex Balance history is never fabricated.
  let scopedId: string | null;
  try {
    scopedId = assertExpectedBackupWorkspaceId(expectedHouseholdId);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Không gian tài chính không hợp lệ." };
  }

  const { data, error } = scopedId
    ? await supabase.rpc("restore_finance_backup_scoped", {
        p_backup: validation.backup,
        p_expected_household_id: scopedId,
      })
    : await supabase.rpc("restore_finance_backup", { p_backup: validation.backup });

  if (error) {
    console.error("[financeStorage] restoreFinanceBackup:", error.message);
    return { error: mapFinanceBackupError(error) };
  }

  const receiptError = validateFinanceRestoreReceipt(data, validation.backup);
  if (receiptError) {
    console.error(
      "[financeStorage] restoreFinanceBackup returned an invalid receipt:",
      data,
    );
    return { error: receiptError };
  }

  return { error: null };
}

function createEmptyFinanceBackupV4(
  exportedAt = new Date().toISOString(),
): FinanceBackupV4 {
  const data: FinanceBackupData = {
    wallets: [],
    categories: [],
    transactions: [],
    debts: [],
    goals: [],
    budgets: [],
    investments: [],
    savings: [],
    saving_transactions: [],
    forex_accounts: [],
    forex_cash_transactions: [],
    net_worth_snapshots: [],
    forex_balance_snapshots: [],
  };

  return {
    format: FINANCE_BACKUP_FORMAT,
    version: FINANCE_BACKUP_VERSION,
    exported_at: exportedAt,
    data,
  };
}

function withSnapshotTimestamps<T extends FinanceBackupRow>(
  row: T,
  timestamp: string,
): FinanceBackupRow {
  return {
    ...row,
    created_at: row.created_at ?? timestamp,
    updated_at: row.updated_at ?? timestamp,
  };
}

const LEGACY_FUTURE_ALLOCATION_CATEGORY_IDS = new Set([
  "saving-demo",
  "trading-capital",
]);

function isLegacyFutureAllocationCategoryId(
  categoryId: string | null | undefined,
): boolean {
  return Boolean(
    categoryId && LEGACY_FUTURE_ALLOCATION_CATEGORY_IDS.has(categoryId),
  );
}

function sanitizeDemoFinanceData(
  demoData: ReturnType<typeof buildDemoFinanceData>,
): ReturnType<typeof buildDemoFinanceData> {
  const categories = demoData.categories.filter(
    (category) => !isLegacyFutureAllocationCategoryId(category.id),
  );

  const transactions = demoData.transactions.filter(
    (transaction) =>
      !isLegacyFutureAllocationCategoryId(transaction.categoryId),
  );

  const budgets = demoData.budgets.filter(
    (budget) => !isLegacyFutureAllocationCategoryId(budget.categoryId),
  );

  const goals = demoData.goals.map((goal) => ({
    ...goal,
    linkedSavingIds: goal.linkedSavingIds ?? [],
    savingCategoryIds: (goal.savingCategoryIds ?? []).filter(
      (categoryId) => !isLegacyFutureAllocationCategoryId(categoryId),
    ),
  }));

  return {
    ...demoData,
    categories,
    transactions,
    budgets,
    goals,
  };
}

function getLocalUiDemoData() {
  return sanitizeDemoFinanceData(buildDemoFinanceData(LOCAL_UI_USER_ID));
}

// ─── Category planning group mapping ─────────────────────────────────────────
// `planning_group` remains the operational classification.
// `financial_group` is retained only for backward-compatible row round-tripping.
// Existing rows with NULL financial_group remain valid and are not backfilled here.

type CategoryDbRow = Omit<
  Category,
  | "planningGroup"
  | "financialGroup"
  | "isRecurring"
  | "recurrence"
  | "defaultAmount"
  | "defaultWalletId"
  | "nextRunDate"
> & {
  planning_group?: CategoryPlanningGroup | null;
  financial_group?: FinancialGroup | null;
  is_recurring?: boolean | null;
  recurrence?: Category["recurrence"] | null;
  default_amount?: number | string | null;
  default_wallet_id?: string | null;
  next_run_date?: string | null;
  user_id?: string;
};

function inferDefaultPlanningGroup(
  category: Pick<Category, "type" | "name">,
): CategoryPlanningGroup {
  return inferCategoryPlanningGroup(category);
}

function fromCategoryRow(row: CategoryDbRow): Category {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    planningGroup: row.planning_group ?? inferDefaultPlanningGroup(row),
    financialGroup: row.financial_group ?? undefined,
    isRecurring: row.is_recurring ?? false,
    recurrence: row.recurrence ?? undefined,
    defaultAmount:
      row.default_amount === null || row.default_amount === undefined
        ? undefined
        : Number(row.default_amount),
    defaultWalletId: row.default_wallet_id ?? undefined,
    nextRunDate: row.next_run_date ?? undefined,
  };
}

function toCategoryRow(category: Category): Omit<CategoryDbRow, "user_id"> {
  return {
    id: category.id,
    name: category.name,
    type: category.type,
    planning_group:
      category.planningGroup ?? inferDefaultPlanningGroup(category),
    financial_group: category.financialGroup ?? null,
    // RECURRING-MONEY-MANAGER-1: is_recurring is the active/paused flag;
    // schedule metadata is orthogonal and must survive a pause. New ordinary
    // categories still serialize nulls because their optional fields are absent.
    is_recurring: category.isRecurring ?? false,
    recurrence: category.recurrence ?? null,
    default_amount: category.defaultAmount ?? null,
    default_wallet_id: category.defaultWalletId ?? null,
    next_run_date: category.nextRunDate ?? null,
  };
}

type GoalDbRow = Goal & {
  saving_category_ids?: string[] | null;
  user_id?: string;
};

const GOAL_SAVING_LINK_PREFIX = "saving:";
const GOAL_CATEGORY_LINK_PREFIX = "category:";

function decodeGoalFundingLinks(row: GoalDbRow) {
  const rawLinks = row.saving_category_ids ?? row.savingCategoryIds ?? [];
  const linkedSavingIds = [...(row.linkedSavingIds ?? [])];
  const savingCategoryIds: string[] = [];

  for (const rawLink of rawLinks) {
    if (rawLink.startsWith(GOAL_SAVING_LINK_PREFIX)) {
      linkedSavingIds.push(rawLink.slice(GOAL_SAVING_LINK_PREFIX.length));
      continue;
    }
    if (rawLink.startsWith(GOAL_CATEGORY_LINK_PREFIX)) {
      savingCategoryIds.push(rawLink.slice(GOAL_CATEGORY_LINK_PREFIX.length));
      continue;
    }

    // Pre-GOAL-SAVINGS-SSOT-1 rows are intentionally left unclassified here.
    // `resolveGoalFundingLinks` owns the migration because only callers that
    // have the real Savings snapshot can safely distinguish an old Saving ID
    // from a legacy Category ID.
    savingCategoryIds.push(rawLink);
  }

  return {
    linkedSavingIds: [...new Set(linkedSavingIds.filter(Boolean))],
    savingCategoryIds: [...new Set(savingCategoryIds.filter(Boolean))],
  };
}

function encodeGoalFundingLinks(goal: Goal) {
  return [
    ...(goal.savingCategoryIds ?? []).map(
      (id) => `${GOAL_CATEGORY_LINK_PREFIX}${id}`,
    ),
    ...(goal.linkedSavingIds ?? []).map(
      (id) => `${GOAL_SAVING_LINK_PREFIX}${id}`,
    ),
  ];
}

function fromGoalRow(row: GoalDbRow): Goal {
  const links = decodeGoalFundingLinks(row);
  return {
    id: row.id,
    name: row.name,
    targetAmount: row.targetAmount,
    currentAmount: row.currentAmount,
    ...links,
  };
}

function toGoalRow(goal: Goal): Omit<GoalDbRow, "user_id"> {
  return {
    id: goal.id,
    name: goal.name,
    targetAmount: goal.targetAmount,
    currentAmount: goal.currentAmount,
    saving_category_ids: encodeGoalFundingLinks(goal),
  };
}

type TransactionDbRow = Omit<
  Transaction,
  | "transferFee"
  | "exchangeRate"
  | "transferReference"
  | "transferReferenceType"
  | "sourceType"
  | "destinationType"
> & {
  user_id?: string;
  transfer_fee?: number | null;
  exchange_rate?: number | null;
  transfer_reference?: string | null;
  transfer_reference_type?: string | null;
  source_type?: string | null;
  destination_type?: string | null;
  transferFee?: number | null;
  exchangeRate?: number | null;
  transferReference?: string | null;
  transferReferenceType?: string | null;
  sourceType?: string | null;
  destinationType?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

function fromTransactionRow(row: TransactionDbRow): Transaction {
  return {
    id: row.id,
    type: row.type,
    amount: row.amount,
    categoryId: row.categoryId,
    walletId: row.walletId,
    note: row.note ?? "",
    date: row.date,
    transferToWalletId: row.transferToWalletId ?? undefined,
    transferFee: row.transfer_fee ?? row.transferFee ?? undefined,
    exchangeRate: row.exchange_rate ?? row.exchangeRate ?? undefined,
    transferReference:
      row.transfer_reference ?? row.transferReference ?? undefined,
    transferReferenceType:
      row.transfer_reference_type ?? row.transferReferenceType ?? undefined,
    sourceType: row.source_type ?? row.sourceType ?? undefined,
    destinationType: row.destination_type ?? row.destinationType ?? undefined,
    isRecurring: row.isRecurring ?? undefined,
    recurrence: row.recurrence ?? undefined,
    nextRunDate: row.nextRunDate ?? undefined,
    ...((row.created_at ?? row.createdAt)
      ? { createdAt: row.created_at ?? row.createdAt ?? undefined }
      : {}),
    ...((row.updated_at ?? row.updatedAt)
      ? { updatedAt: row.updated_at ?? row.updatedAt ?? undefined }
      : {}),
  } as Transaction;
}

function toTransactionRow(
  transaction: Transaction,
): Omit<TransactionDbRow, "user_id"> {
  return {
    id: transaction.id,
    type: transaction.type,
    amount: transaction.amount,
    categoryId: transaction.categoryId,
    walletId: transaction.walletId,
    note: transaction.note ?? "",
    date: transaction.date,
    transferToWalletId: transaction.transferToWalletId,
    isRecurring: transaction.isRecurring,
    recurrence: transaction.recurrence,
    nextRunDate: transaction.nextRunDate,
    transfer_fee: transaction.transferFee,
    exchange_rate: transaction.exchangeRate,
    transfer_reference: transaction.transferReference,
    transfer_reference_type:
      getTransferReferenceType(transaction) ??
      inferTransferReferenceType(transaction),
    source_type: getSourceType(transaction) ?? inferSourceType(transaction),
    destination_type:
      getDestinationType(transaction) ?? inferDestinationType(transaction),
  };
}

type WalletDbRow = {
  id: string;
  user_id: string;
  name: string;
  type: Wallet["type"];
  balance: number;
};

type DebtDbRow = {
  id: string;
  user_id: string;
  name: string;
  totalAmount: number;
  remainingAmount: number;
  interestRate?: number | null;
  minimumPayment?: number | null;
  dueDate?: string | null;
  loanTermMonths?: number | null;
};

type BudgetDbRow = {
  id: string;
  user_id: string;
  categoryId: string;
  month: string;
  limitAmount: number;
  rolloverAmount?: number | null;
  warningThreshold?: number | null;
  criticalThreshold?: number | null;
};

type InvestmentDbRow = {
  id: string;
  user_id: string;
  name: string;
  type: Investment["type"];
  symbol?: string | null;
  investedAmount: number;
  currentValue: number;
  purchaseDate?: string | null;
  notes?: string | null;
  quantity?: number | null;
  averageCost?: number | null;
  currentPrice?: number | null;
};

type ForexAccountDbRow = {
  id: string;
  user_id: string;
  name: string;
  broker: string;
  account_number?: string | null;
  currency: string;
  status: ForexAccount["status"];
  opened_at?: string | null;
  notes?: string | null;
  current_equity?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ForexCashTransactionDbRow = {
  id: string;
  user_id: string;
  forex_account_id: string;
  wallet_id: string;
  type: ForexCashTransaction["type"];
  amount: number;
  currency: string;
  fee?: number | null;
  transaction_date: string;
  transaction_time?: string | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function fromForexAccountRow(row: ForexAccountDbRow): ForexAccount {
  const equityRaw = row.current_equity;
  const equityParsed =
    equityRaw === null || equityRaw === undefined || equityRaw === ""
      ? null
      : Number(equityRaw);

  return {
    id: row.id,
    name: row.name,
    broker: row.broker,
    accountNumber: row.account_number ?? undefined,
    currency: "VND",
    status: row.status,
    openedAt: row.opened_at ?? undefined,
    notes: row.notes ?? undefined,
    currentEquity:
      equityParsed !== null && Number.isFinite(equityParsed)
        ? equityParsed
        : null,
  };
}

function fromForexCashTransactionRow(
  row: ForexCashTransactionDbRow,
): ForexCashTransaction {
  return {
    id: row.id,
    forexAccountId: row.forex_account_id,
    walletId: row.wallet_id,
    type: row.type,
    amount: Number(row.amount ?? 0),
    currency: "VND",
    fee: Number(row.fee ?? 0),
    transactionDate: row.transaction_date,
    transactionTime: String(row.transaction_time ?? "00:00").slice(0, 5),
    transactedAt: `${row.transaction_date}T${String(row.transaction_time ?? "00:00:00").slice(0, 8)}`,
    createdAt: row.created_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    notes: row.notes ?? undefined,
  };
}

function toWalletRow(wallet: Wallet, userId: string): WalletDbRow {
  return {
    id: wallet.id,
    user_id: userId,
    name: wallet.name,
    type: wallet.type,
    balance: wallet.balance,
  };
}

function toDebtRow(debt: Debt, userId: string): DebtDbRow {
  return {
    id: debt.id,
    user_id: userId,
    name: debt.name,
    totalAmount: debt.totalAmount,
    remainingAmount: debt.remainingAmount,
    interestRate: debt.interestRate ?? null,
    minimumPayment: debt.minimumPayment ?? null,
    dueDate: debt.dueDate ?? null,
    loanTermMonths: debt.loanTermMonths ?? null,
  };
}

function toBudgetRow(budget: Budget, userId: string): BudgetDbRow {
  return {
    id: budget.id,
    user_id: userId,
    categoryId: budget.categoryId,
    month: budget.month,
    limitAmount: budget.limitAmount,
    rolloverAmount: budget.rolloverAmount ?? null,
    warningThreshold: budget.warningThreshold ?? null,
    criticalThreshold: budget.criticalThreshold ?? null,
  };
}

function toInvestmentRow(
  investment: Investment,
  userId: string,
): InvestmentDbRow {
  return {
    id: investment.id,
    user_id: userId,
    name: investment.name,
    type: investment.type,
    symbol: investment.symbol ?? null,
    investedAmount: investment.investedAmount,
    currentValue: investment.currentValue,
    purchaseDate: investment.purchaseDate ?? null,
    notes: investment.notes ?? null,
    quantity: investment.quantity ?? null,
    averageCost: investment.averageCost ?? null,
    currentPrice: investment.currentPrice ?? null,
  };
}

function toCategoryInsertRow(
  category: Category,
  userId: string,
): Omit<CategoryDbRow, "userId"> {
  return {
    ...toCategoryRow(category),
    user_id: userId,
  };
}

function toGoalInsertRow(
  goal: Goal,
  userId: string,
): Omit<GoalDbRow, "userId"> {
  return {
    ...toGoalRow(goal),
    user_id: userId,
  };
}

type TransactionWithEngineFields = Transaction & {
  transferReferenceType?: string | null;
  transfer_reference_type?: string | null;
  sourceType?: string | null;
  source_type?: string | null;
  destinationType?: string | null;
  destination_type?: string | null;
};

function getTransferReferenceType(transaction: Transaction) {
  const tx = transaction as TransactionWithEngineFields;
  return tx.transferReferenceType ?? tx.transfer_reference_type ?? undefined;
}

function getSourceType(transaction: Transaction) {
  const tx = transaction as TransactionWithEngineFields;
  return tx.sourceType ?? tx.source_type ?? undefined;
}

function getDestinationType(transaction: Transaction) {
  const tx = transaction as TransactionWithEngineFields;
  return tx.destinationType ?? tx.destination_type ?? undefined;
}

function inferTransferReferenceType(transaction: Transaction) {
  const explicitType = normalizeEngineText(
    getTransferReferenceType(transaction),
  );
  if (explicitType) return explicitType;

  const kind = inferTransactionKind(transaction);
  if (
    kind === "saving_deposit" ||
    kind === "saving_withdraw" ||
    kind === "saving_close"
  ) {
    return "saving";
  }

  if (transaction.type === "transfer") return "wallet";
  return undefined;
}

function inferSourceType(transaction: Transaction) {
  const explicitType = normalizeEngineText(getSourceType(transaction));
  if (explicitType) return explicitType;

  const kind = inferTransactionKind(transaction);
  if (kind === "income") return "external";
  if (kind === "expense") return "wallet";
  if (kind === "saving_deposit") return "wallet";
  if (kind === "saving_withdraw" || kind === "saving_close") return "saving";
  if (kind === "wallet_transfer") return "wallet";

  return undefined;
}

function inferDestinationType(transaction: Transaction) {
  const explicitType = normalizeEngineText(getDestinationType(transaction));
  if (explicitType) return explicitType;

  const kind = inferTransactionKind(transaction);
  if (kind === "income") return "wallet";
  if (kind === "expense") return "external";
  if (kind === "saving_deposit") return "saving";
  if (kind === "saving_withdraw" || kind === "saving_close") return "wallet";
  if (kind === "wallet_transfer") return "wallet";

  return undefined;
}

function normalizeTransactionForStorage(transaction: Transaction): Transaction {
  // Finance Engine v2 stores every asset movement as a transfer.
  // Saving deposit / withdraw / close are classified by
  // transfer_reference_type + source_type + destination_type, not by income/expense.
  return {
    ...transaction,
    type:
      inferTransferReferenceType(transaction) === "saving"
        ? "transfer"
        : transaction.type,
  } as Transaction;
}

function toTransactionInsertRow(
  transaction: Transaction,
  userId: string,
): Omit<TransactionDbRow, "userId"> {
  const normalizedTransaction = normalizeTransactionForStorage(transaction);
  const row = toTransactionRow(normalizedTransaction);

  return {
    ...row,
    user_id: userId,
  };
}

/** Verify the confirmed recurring draft against the live server scope. */
export async function assertRecurringFinanceScope(expected: { actorId: string; ownerId: string }): Promise<void> {
  const message = "Không gian tài chính đã thay đổi hoặc chưa được xác minh. Vui lòng mở lại giao dịch định kỳ.";
  const { data: before, error: beforeError } = await supabase.auth.getSession();
  if (beforeError || before.session?.user.id !== expected.actorId || await getAuthUserId() !== expected.ownerId) throw new Error(message);
  const { data: owner, error } = await supabase.rpc("get_finance_scope_owner_user_id");
  const { data: after, error: afterError } = await supabase.auth.getSession();
  if (error || owner !== expected.ownerId || afterError || after.session?.user.id !== expected.actorId || await getAuthUserId() !== expected.ownerId) throw new Error(message);
}

// ─── Readers ─────────────────────────────────────────────────────────────────

export type FinanceCountDomain =
  | "wallets" | "categories" | "transactions" | "debts" | "goals"
  | "budgets" | "investments" | "savings" | "forex_accounts";

/** Settings requires counts, not amounts/notes or a paginated ledger.
 * Keep the three legacy-category filters identical to the visible readers.
 * An exact HEAD result with a missing count is a failure, never zero.
 */
export async function getFinanceRowCount(domain: FinanceCountDomain): Promise<number> {
  if (LOCAL_UI_MODE) {
    const demo = getLocalUiDemoData();
    switch (domain) {
      case "savings":
      case "forex_accounts": return 0;
      default: return demo[domain].length;
    }
  }
  const scopeRevision = getFinanceScopeRevision();
  const userId = await getAuthUserId();
  if (!userId) throw new Error(ERR_NO_AUTH);
  const excluded = "(" + [...LEGACY_FUTURE_ALLOCATION_CATEGORY_IDS].join(",") + ")";
  let query = supabase.from(domain).select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (domain === "categories") {
    query = query.not("id", "in", excluded);
  } else if (domain === "transactions" || domain === "budgets") {
    // Null category IDs were not filtered by the existing JS predicate.
    query = query.or("categoryId.is.null,categoryId.not.in." + excluded);
  }
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  const currentOwner = await getAuthUserId();
  if (scopeRevision !== getFinanceScopeRevision() || currentOwner !== userId) {
    throw new Error("Không gian tài chính đã thay đổi. Vui lòng thử lại.");
  }
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) {
    throw new Error("Không thể xác minh số lượng dữ liệu tài chính.");
  }
  return count;
}


export async function getWallets(): Promise<Wallet[]> {
  if (LOCAL_UI_MODE) return getLocalUiDemoData().wallets;

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("wallets")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getWallets:", error.message);
    throw new Error(error.message);
  }
  return (data ?? []) as Wallet[];
}

export async function getCategories(): Promise<Category[]> {
  if (LOCAL_UI_MODE) return getLocalUiDemoData().categories;

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("categories")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getCategories:", error.message);
    throw new Error(error.message);
  }
  return ((data ?? []) as CategoryDbRow[])
    .filter((row) => !isLegacyFutureAllocationCategoryId(row.id))
    .map(fromCategoryRow);
}

export async function getTransactions(): Promise<Transaction[]> {
  if (LOCAL_UI_MODE) {
    return [...getLocalUiDemoData().transactions].sort((a, b) =>
      b.date.localeCompare(a.date),
    );
  }

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("transactions")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("date", { ascending: false })
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getTransactions:", error.message);
    throw new Error(error.message);
  }
  return ((data ?? []) as TransactionDbRow[])
    .filter((row) => !isLegacyFutureAllocationCategoryId(row.categoryId))
    .map(fromTransactionRow);
}

/** Bounded metadata query for the forecast: legacy schedules may have been
 * created before the ordinary analytics window. Include paused/mirror rows
 * for the canonical recurring reconciliation, without reading the full ledger. */
export async function getRecurringScheduleTransactions(): Promise<Transaction[]> {
  if (LOCAL_UI_MODE) {
    return getLocalUiDemoData().transactions.filter(t =>
      (t.type === "income" || t.type === "expense") &&
      Boolean(t.isRecurring || t.recurrence || t.nextRunDate));
  }
  const revision = getFinanceScopeRevision();
  const userId = await getAuthUserId();
  if (!userId) throw new Error(ERR_NO_AUTH);
  const { data, error } = await readCompleteRows(supabase
    .from("transactions")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .in("type", ["income", "expense"])
    .or("isRecurring.eq.true,recurrence.not.is.null,nextRunDate.not.is.null")
    .order("date", { ascending: false })
    .order("id", { ascending: true }));
  if (error) throw new Error(error.message);
  const currentOwner = await getAuthUserId();
  if (revision !== getFinanceScopeRevision() || currentOwner !== userId) {
    throw new Error("Không gian tài chính đã thay đổi. Vui lòng thử lại.");
  }
  return ((data ?? []) as TransactionDbRow[])
    .filter(row => !isLegacyFutureAllocationCategoryId(row.categoryId))
    .map(fromTransactionRow);
}

/**
 * Same as getTransactions(), scoped to an inclusive date range. Callers that
 * only need a bounded window (e.g. the Dashboard, which only ever derives
 * figures for the selected year) should use this instead of fetching the
 * user's entire transaction history.
 */
export async function getTransactionsInRange(
  startDate: string,
  endDate: string,
): Promise<Transaction[]> {
  if (LOCAL_UI_MODE) {
    return getLocalUiDemoData()
      .transactions.filter(
        (transaction) =>
          transaction.date >= startDate && transaction.date <= endDate,
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("transactions")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .gte("date", startDate)
    .lte("date", endDate)
    .order("date", { ascending: false })
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getTransactionsInRange:", error.message);
    throw new Error(error.message);
  }
  return ((data ?? []) as TransactionDbRow[])
    .filter((row) => !isLegacyFutureAllocationCategoryId(row.categoryId))
    .map(fromTransactionRow);
}

/**
 * Minimal whole-history transaction reader for cumulative Goal funding.
 *
 * General analytics pages should keep using bounded date-range reads. Goal
 * progress is different: legacy category-linked goals are cumulative, so a
 * selected year/analytics window must never change their effective balance.
 * Only the fields read by `calculateGoalFundingSnapshot` are selected.
 */
export async function getGoalFundingTransactions(): Promise<Transaction[]> {
  if (LOCAL_UI_MODE) {
    return getLocalUiDemoData()
      .transactions.filter(
        (transaction) =>
          transaction.type === "expense" || transaction.type === "saving",
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("transactions")
    .select("id,type,amount,categoryId,walletId,note,date", { count: "exact" })
    .eq("user_id", userId)
    // The mapping below already excludes every other transaction type.
    // Push the same predicate to PostgREST to avoid fetching irrelevant rows.
    .in("type", ["expense", "saving"])
    .order("date", { ascending: false })
    .order("id", { ascending: true }));
  if (error) {
    console.error(
      "[financeStorage] getGoalFundingTransactions:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as Array<{
    id: string;
    type: Transaction["type"];
    amount: number;
    categoryId: string;
    walletId: string;
    note: string | null;
    date: string;
  }>)
    .filter(
      (row) =>
        !isLegacyFutureAllocationCategoryId(row.categoryId) &&
        (row.type === "expense" || row.type === "saving"),
    )
    .map((row) => ({
      id: row.id,
      type: row.type,
      amount: Number(row.amount || 0),
      categoryId: row.categoryId,
      walletId: row.walletId,
      note: row.note ?? "",
      date: row.date,
    }));
}

export async function getDebts(): Promise<Debt[]> {
  if (LOCAL_UI_MODE) return getLocalUiDemoData().debts;

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("debts")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getDebts:", error.message);
    throw new Error(error.message);
  }
  return (data ?? []) as Debt[];
}

export async function getGoals(): Promise<Goal[]> {
  if (LOCAL_UI_MODE) return getLocalUiDemoData().goals;

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("goals")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getGoals:", error.message);
    throw new Error(error.message);
  }
  return ((data ?? []) as GoalDbRow[]).map((row) => {
    const goal = fromGoalRow(row);
    return {
      ...goal,
      linkedSavingIds: goal.linkedSavingIds ?? [],
      savingCategoryIds: (goal.savingCategoryIds ?? []).filter(
        (categoryId) => !isLegacyFutureAllocationCategoryId(categoryId),
      ),
    };
  });
}

export async function getSavings(): Promise<SavingAccount[]> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("savings")
    .select("id,name,type,balance,interest_rate,maturity_date,notes", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getSavings:", error.message);
    throw new Error(error.message);
  }

  return ((data ?? []) as Array<{
    id: string;
    name: string;
    type: SavingAccount["type"];
    balance: number | string | null;
    interest_rate: number | string | null;
    maturity_date: string | null;
    notes: string | null;
  }>).map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    balance: Number(row.balance ?? 0),
    interestRate:
      row.interest_rate === null || row.interest_rate === undefined
        ? undefined
        : Number(row.interest_rate),
    maturityDate: row.maturity_date ?? undefined,
    notes: row.notes ?? undefined,
  }));
}

export async function getBudgets(): Promise<Budget[]> {
  if (LOCAL_UI_MODE) return getLocalUiDemoData().budgets;

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("budgets")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getBudgets:", error.message);
    throw new Error(error.message);
  }
  return ((data ?? []) as Budget[]).filter(
    (budget) => !isLegacyFutureAllocationCategoryId(budget.categoryId),
  );
}

export async function getInvestments(): Promise<Investment[]> {
  if (LOCAL_UI_MODE) return getLocalUiDemoData().investments;

  const userId = await getAuthUserId();
  if (!userId) return [];
  const { data, error } = await readCompleteRows(supabase
    .from("investments")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));
  if (error) {
    console.error("[financeStorage] getInvestments:", error.message);
    throw new Error(error.message);
  }
  return (data ?? []) as Investment[];
}

export async function getInvestmentCapitalMovements(): Promise<Transaction[]> {
  if (LOCAL_UI_MODE) {
    return getLocalUiDemoData().transactions.filter(
      isInvestmentManagedTransaction,
    );
  }

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("transactions")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .eq("transfer_reference_type", "investment")
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));

  if (error) {
    console.error(
      "[financeStorage] getInvestmentCapitalMovements:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as TransactionDbRow[]).map(fromTransactionRow);
}

type ForexBalanceSnapshotDbRow = {
  id: string;
  forex_account_id: string;
  balance: number | string;
  source: string;
  source_transaction_id: string | null;
  captured_at: string;
};

function fromForexBalanceSnapshotRow(
  row: ForexBalanceSnapshotDbRow,
): ForexBalanceSnapshot {
  return {
    id: row.id,
    forexAccountId: row.forex_account_id,
    balance: Number(row.balance),
    source: row.source as ForexBalanceSnapshotSource,
    sourceTransactionId: row.source_transaction_id ?? undefined,
    capturedAt: row.captured_at,
  };
}
type NetWorthSnapshotDbRow = {
  id: string;
  snapshot_month: string;
  cash_and_wallets: number | string;
  savings: number | string;
  investments: number | string;
  forex: number | string;
  total_assets: number | string;
  total_debt: number | string;
  net_worth: number | string;
  captured_at: string;
};

function fromNetWorthSnapshotRow(row: NetWorthSnapshotDbRow): NetWorthSnapshot {
  return {
    id: row.id,
    snapshotMonth: row.snapshot_month,
    cashAndWallets: Number(row.cash_and_wallets),
    savings: Number(row.savings),
    investments: Number(row.investments),
    forex: Number(row.forex),
    totalAssets: Number(row.total_assets),
    totalDebt: Number(row.total_debt),
    netWorth: Number(row.net_worth),
    capturedAt: row.captured_at,
  };
}

/**
 * Reads persisted canonical monthly Net Worth snapshots for one bounded range.
 * Missing months remain missing; this function never reconstructs history from
 * current balances or transaction deltas.
 */
export async function getNetWorthSnapshotsInRange(
  startMonth: string,
  endMonth: string,
): Promise<NetWorthSnapshot[]> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("net_worth_snapshots")
    .select(
      "id,snapshot_month,cash_and_wallets,savings,investments,forex,total_assets,total_debt,net_worth,captured_at", { count: "exact" })
    .eq("user_id", userId)
    .gte("snapshot_month", startMonth)
    .lte("snapshot_month", endMonth)
    .order("snapshot_month", { ascending: true })
    .order("id", { ascending: true }));

  if (error) {
    console.error(
      "[financeStorage] getNetWorthSnapshotsInRange:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as NetWorthSnapshotDbRow[]).map(
    fromNetWorthSnapshotRow,
  );
}

/**
 * FOREX-BALANCE-ASOF-1 read boundary. Returns only Balance observations that
 * existed by the exact cutoff. Historical calculators choose the latest row
 * per account and never pull a future Balance backwards into an older period.
 */
export async function getForexBalanceSnapshotsUpTo(
  cutoffAt: string,
): Promise<ForexBalanceSnapshot[]> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("forex_balance_snapshots")
    .select(
      "id,forex_account_id,balance,source,source_transaction_id,captured_at", { count: "exact" })
    .eq("user_id", userId)
    .lte("captured_at", cutoffAt)
    .order("captured_at", { ascending: true })
    .order("id", { ascending: true }));

  if (error) {
    console.error(
      "[financeStorage] getForexBalanceSnapshotsUpTo:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as ForexBalanceSnapshotDbRow[]).map(
    fromForexBalanceSnapshotRow,
  );
}
export async function getForexAccounts(): Promise<ForexAccount[]> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("forex_accounts")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));

  if (error) {
    console.error("[financeStorage] getForexAccounts:", error.message);
    throw new Error(error.message);
  }

  return ((data ?? []) as ForexAccountDbRow[]).map(fromForexAccountRow);
}

export async function getForexCashTransactions(): Promise<
  ForexCashTransaction[]
> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("forex_cash_transactions")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("transaction_date", { ascending: false })
    .order("transaction_time", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));

  if (error) {
    console.error("[financeStorage] getForexCashTransactions:", error.message);
    throw new Error(error.message);
  }

  return ((data ?? []) as ForexCashTransactionDbRow[]).map(
    fromForexCashTransactionRow,
  );
}

export async function getForexCashTransactionsInRange(
  startDate: string,
  endDate: string,
): Promise<ForexCashTransaction[]> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("forex_cash_transactions")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .gte("transaction_date", startDate)
    .lte("transaction_date", endDate)
    .order("transaction_date", { ascending: false })
    .order("transaction_time", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));

  if (error) {
    console.error(
      "[financeStorage] getForexCashTransactionsInRange:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as ForexCashTransactionDbRow[]).map(
    fromForexCashTransactionRow,
  );
}

// ─── Demo seed guard ──────────────────────────────────────────────────────────
// Key stored in localStorage per user. When set, initFinanceDemoData() is a
// no-op — ensures demo data never re-seeds after "Clear All Data".

function seedGuardKey(userId: string): string {
  return `mf-skip-auto-seed-${userId}`;
}

function isSeedBlocked(userId: string): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(seedGuardKey(userId)) === "1";
}

function blockSeed(userId: string): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(seedGuardKey(userId), "1");
  }
}

function unblockSeed(userId: string): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem(seedGuardKey(userId));
  }
}

// ─── Demo Data ────────────────────────────────────────────────────────────────

/**
 * Builds the exact V4 snapshot used by both first-login auto-seed and explicit
 * "Reset Demo Data". Keeping one serializer prevents the two flows from
 * drifting on field names, timestamp defaults, or domain coverage.
 */
function buildDemoFinanceBackup(
  userId: string,
  timestamp = new Date().toISOString(),
): FinanceBackupV4 {
  const demoData = sanitizeDemoFinanceData(buildDemoFinanceData(userId));
  const backup = createEmptyFinanceBackupV4(timestamp);

  backup.data.wallets = demoData.wallets.map((wallet) =>
    withSnapshotTimestamps(toWalletRow(wallet, userId), timestamp),
  );
  backup.data.categories = demoData.categories.map((category) =>
    withSnapshotTimestamps(toCategoryInsertRow(category, userId), timestamp),
  );
  backup.data.transactions = demoData.transactions.map((transaction) =>
    withSnapshotTimestamps(
      toTransactionInsertRow(transaction, userId),
      timestamp,
    ),
  );
  backup.data.debts = demoData.debts.map((debt) =>
    withSnapshotTimestamps(toDebtRow(debt, userId), timestamp),
  );
  backup.data.goals = demoData.goals.map((goal) =>
    withSnapshotTimestamps(toGoalInsertRow(goal, userId), timestamp),
  );
  backup.data.budgets = demoData.budgets.map((budget) =>
    withSnapshotTimestamps(toBudgetRow(budget, userId), timestamp),
  );
  backup.data.investments = demoData.investments.map((investment) =>
    withSnapshotTimestamps(toInvestmentRow(investment, userId), timestamp),
  );

  return backup;
}

/**
 * Seeds demo data on first login ONLY.
 *
 * FINANCE-SEED-1: the browser no longer performs a fail-open "wallets empty?"
 * read followed by independent table upserts. One server-authoritative RPC:
 *   1. serializes competing seed requests for this user;
 *   2. freezes writes to every persisted finance domain for the short
 *      check-and-seed transaction;
 *   3. checks ALL persisted finance domains, including Net Worth history;
 *   4. delegates the replacement to restore_finance_backup, whose function
 *      call is already the all-or-nothing PostgreSQL transaction boundary.
 *
 * The local seed guard remains a UX/product opt-out after Clear All. Database
 * correctness never depends on it: if the RPC fails or any data already
 * exists, no partial seed can be committed.
 */
export async function initFinanceDemoData() {
  if (LOCAL_UI_MODE) return;

  const userId = await getAuthUserId();
  if (!userId) return;

  // Respect explicit "do not auto-seed" flag set by clearAllUserData.
  if (isSeedBlocked(userId)) return;

  const seedSnapshot = buildDemoFinanceBackup(userId);
  const { error } = await supabase.rpc("seed_finance_demo_data", {
    p_seed: seedSnapshot,
  });

  if (error) {
    console.error("[financeStorage] initFinanceDemoData:", error.message);
  }
}

export async function resetFinanceDemoData(expectedHouseholdId?: string): Promise<{
  error: string | null;
}> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // FOREX-BALANCE-ASOF-CROSSPAGE-1: reset remains a complete V4 atomic replacement across all persisted finance domains.
  // FINANCE-SEED-1 reuses the same snapshot serializer as first-login seed so
  // both paths cannot drift on demo rows or persisted field names.
  const backup = buildDemoFinanceBackup(userId);

  const result = await restoreFinanceBackup(backup, expectedHouseholdId);
  if (result.error) return result;

  // Only re-enable automatic demo seeding after the atomic replacement has
  // actually committed. A failed reset must never change this guard.
  unblockSeed(userId);
  return { error: null };
}

export async function clearAllUserData(expectedHouseholdId?: string): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // FOREX-BALANCE-ASOF-CROSSPAGE-1: an empty V4 snapshot covers every persisted finance domain:
  // wallets, categories, transactions, debts, goals, budgets, investments,
  // savings, saving_transactions, forex_accounts, forex_cash_transactions,
  // net_worth_snapshots, and forex_balance_snapshots.
  // restore_finance_backup performs the destructive work inside one PostgreSQL
  // transaction, so Clear All can no longer stop halfway through.
  const result = await restoreFinanceBackup(createEmptyFinanceBackupV4(), expectedHouseholdId);
  if (result.error) return result;

  // Prevent auto-seed from re-populating demo data on next page load. Set this
  // only after the database clear has committed successfully.
  blockSeed(userId);
  return { error: null };
}

/** @deprecated Use clearAllUserData(). */
export const clearAllData = clearAllUserData;

/**
 * @deprecated FINANCE-DATA-2 no longer accepts unversioned collection bags.
 * Kept as a compatibility alias so any stale caller fails safe through the
 * same V2 preflight instead of clearing data first.
 */
export async function importAllData(
  backup: unknown,
): Promise<{ error: string | null }> {
  return restoreFinanceBackup(backup);
}

// ─── Finance Engine v2: Transaction CRUD + Balance Sync ────────────────

type TransactionKind =
  | "income"
  | "expense"
  | "wallet_transfer"
  | "saving_deposit"
  | "saving_withdraw"
  | "saving_close";

type BalanceEffect = {
  walletId: string;
  delta: number;
};

function normalizeEngineText(value: string | null | undefined) {
  return (value ?? "")
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

const SAVINGS_MANAGED_TRANSACTION_ERROR =
  "Giao dịch tiết kiệm là bút toán hệ thống do module Tiết kiệm quản lý. Hãy tạo giao dịch bù hoặc tất toán tại trang Tiết kiệm thay vì sửa/xóa từ Giao dịch.";
const INVESTMENT_MANAGED_TRANSACTION_ERROR =
  "Dòng vốn đầu tư là bút toán hệ thống do module Đầu tư quản lý. Hãy nạp/rút vốn tại trang Đầu tư thay vì sửa/xóa từ Giao dịch.";

function isSavingsManagedFinanceTransaction(transaction: Transaction) {
  if (transaction.type !== "transfer") return false;

  const referenceType = normalizeEngineText(getTransferReferenceType(transaction));
  const sourceType = normalizeEngineText(getSourceType(transaction));
  const destinationType = normalizeEngineText(getDestinationType(transaction));

  return (
    referenceType === "saving" ||
    sourceType === "saving" ||
    destinationType === "saving"
  );
}

function inferTransactionKind(transaction: Transaction): TransactionKind {
  const transferReferenceType = normalizeEngineText(
    getTransferReferenceType(transaction),
  );
  const sourceType = normalizeEngineText(getSourceType(transaction));
  const destinationType = normalizeEngineText(getDestinationType(transaction));

  if (transaction.type === "transfer" && transferReferenceType === "saving") {
    if (sourceType === "saving" && destinationType === "wallet") {
      const reference = normalizeEngineText(transaction.transferReference);
      const note = normalizeEngineText(transaction.note);
      if (
        reference.includes("saving_close") ||
        note.includes("tat toan tiet kiem")
      ) {
        return "saving_close";
      }
      return "saving_withdraw";
    }

    if (sourceType === "wallet" && destinationType === "saving") {
      return "saving_deposit";
    }
  }

  if (transaction.type === "income") return "income";
  if (transaction.type === "expense") return "expense";

  const note = normalizeEngineText(transaction.note);
  const reference = normalizeEngineText(transaction.transferReference);
  const text = `${note} ${reference}`.trim();

  if (
    text.includes("tat toan tiet kiem") ||
    text.startsWith("tat toan") ||
    text.includes("saving_close")
  ) {
    return "saving_close";
  }

  if (
    text.startsWith("rut tu tiet kiem") ||
    text.startsWith("rut tien tu tiet kiem") ||
    text.includes("saving_withdraw")
  ) {
    return "saving_withdraw";
  }

  if (
    text.startsWith("nap vao tiet kiem") ||
    text.startsWith("gui vao tiet kiem") ||
    text.startsWith("nap them vao tiet kiem") ||
    text.includes("saving_deposit")
  ) {
    return "saving_deposit";
  }

  return "wallet_transfer";
}

function getTransactionEffects(transaction: Transaction): BalanceEffect[] {
  const amount = Math.max(0, Number(transaction.amount) || 0);
  const kind = inferTransactionKind(transaction);

  switch (kind) {
    case "income":
      return [{ walletId: transaction.walletId, delta: amount }];

    case "expense":
      return [{ walletId: transaction.walletId, delta: -amount }];

    case "wallet_transfer":
      if (!transaction.transferToWalletId) return [];
      return [
        { walletId: transaction.walletId, delta: -amount },
        { walletId: transaction.transferToWalletId, delta: amount },
      ];

    case "saving_deposit":
      // Money leaves a wallet and becomes a saving asset.
      // Saving balance is handled by the Savings module / saving_transactions.
      return [{ walletId: transaction.walletId, delta: -amount }];

    case "saving_withdraw":
    case "saving_close":
      // Money leaves a saving asset and enters the selected wallet.
      // Saving balance is handled by the Savings module / saving_transactions.
      return [{ walletId: transaction.walletId, delta: amount }];
  }
}

/**
 * Maps the custom SQLSTATEs raised by the create/update/delete_finance_
 * transaction RPCs (see supabase/finance-engine-2-atomic-transactions.sql)
 * back to the same user-facing Vietnamese messages the previous JS-side
 * compensation logic used, so no caller/UI copy needed to change.
 */
function mapFinanceEngineError(error: { code?: string; message: string }) {
  switch (error.code) {
    case "MFE01":
      return ERR_NO_AUTH;
    case "MFE02":
      return "Không tìm thấy ví liên quan đến giao dịch.";
    case "MFE03":
      return "Không tìm thấy giao dịch.";
    case "MFE04":
      return "Dữ liệu giao dịch không hợp lệ.";
    case "MFE05":
    // wallets_balance_nn CHECK constraint — final backstop for the same rule.
    case "23514":
      return "Số dư ví không đủ để thực hiện thao tác này. Vui lòng chọn ví khác, giảm số tiền hoặc nạp thêm tiền vào ví.";
    case "MFE07":
      return "Giao dịch đã được thay đổi bởi một thao tác khác. Vui lòng tải lại và thử lại.";
    default:
      return error.message;
  }
}

export async function addTransaction(
  transaction: Transaction,
  expectedScope?: {ownerId:string;revision:number},
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  if (expectedScope && (expectedScope.ownerId !== userId || expectedScope.revision !== getFinanceScopeRevision())) {
    return {error:"Không gian tài chính đã thay đổi. Không ghi giao dịch."};
  }

  // CROSS-DOMAIN-INTEGRITY-1: Savings Engine mirror rows are not generic
  // transaction mutations. The Savings RPC owns wallet + savings.balance +
  // saving_transactions atomically; letting this client path create one would
  // update only wallets + the main transactions ledger.
  if (isSavingsManagedFinanceTransaction(transaction)) {
    return { error: SAVINGS_MANAGED_TRANSACTION_ERROR };
  }
  if (isInvestmentManagedTransaction(transaction)) {
    return { error: INVESTMENT_MANAGED_TRANSACTION_ERROR };
  }

  if (
    transaction.type === "transfer" &&
    inferTransactionKind(transaction) === "wallet_transfer"
  ) {
    if (!transaction.transferToWalletId)
      return { error: "Vui lòng chọn ví nhận tiền." };
    if (transaction.walletId === transaction.transferToWalletId) {
      return { error: "Ví chuyển và ví nhận không được trùng nhau." };
    }
  }

  const effects = getTransactionEffects(transaction);
  if (effects.length === 0) {
    return { error: "Không xác định được ảnh hưởng ví của giao dịch." };
  }

  const row = toTransactionInsertRow(transaction, userId);

  // Finance Engine v2: the transaction insert and its wallet balance
  // effect(s) are applied atomically inside create_finance_transaction (see
  // supabase/finance-engine-2-atomic-transactions.sql) — a single Postgres
  // function call, one implicit DB transaction. No manual JS-side rollback
  // is needed: any failure inside the function rolls back the insert and
  // every balance update together.
  const { error } = await supabase.rpc("create_finance_transaction", {
    p_id: row.id,
    p_type: row.type,
    p_amount: row.amount,
    p_category_id: row.categoryId,
    p_wallet_id: row.walletId,
    p_note: row.note,
    p_date: row.date,
    p_transfer_to_wallet_id: row.transferToWalletId ?? null,
    p_is_recurring: row.isRecurring ?? false,
    p_recurrence: row.recurrence ?? null,
    p_next_run_date: row.nextRunDate ?? null,
    p_transfer_fee: row.transfer_fee ?? null,
    p_exchange_rate: row.exchange_rate ?? null,
    p_transfer_reference: row.transfer_reference ?? null,
    p_transfer_reference_type: row.transfer_reference_type ?? null,
    p_source_type: row.source_type ?? null,
    p_destination_type: row.destination_type ?? null,
    p_effect_wallet_id_1: effects[0].walletId,
    p_effect_delta_1: effects[0].delta,
    p_effect_wallet_id_2: effects[1]?.walletId ?? null,
    p_effect_delta_2: effects[1]?.delta ?? null,
  });

  if (error) {
    console.error("[financeStorage] addTransaction:", error.message);
    return { error: mapFinanceEngineError(error) };
  }

  return { error: null };
}

export async function updateTransaction(
  updatedTransaction: Transaction,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { data: oldData, error: fetchErr } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", updatedTransaction.id)
    .eq("user_id", userId)
    .limit(1);

  if (fetchErr) {
    console.error(
      "[financeStorage] updateTransaction – fetch:",
      fetchErr.message,
    );
    return { error: fetchErr.message };
  }

  const oldTransaction = oldData?.[0]
    ? fromTransactionRow(oldData[0] as TransactionDbRow)
    : undefined;

  if (!oldTransaction) {
    return { error: "Không tìm thấy giao dịch cần cập nhật." };
  }

  // A Savings-owned mirror cannot be converted to/from a generic transaction
  // because update_finance_transaction only reconciles Wallet effects.
  if (
    isSavingsManagedFinanceTransaction(oldTransaction) ||
    isSavingsManagedFinanceTransaction(updatedTransaction)
  ) {
    return { error: SAVINGS_MANAGED_TRANSACTION_ERROR };
  }
  if (
    isInvestmentManagedTransaction(oldTransaction) ||
    isInvestmentManagedTransaction(updatedTransaction)
  ) {
    return { error: INVESTMENT_MANAGED_TRANSACTION_ERROR };
  }

  if (
    updatedTransaction.type === "transfer" &&
    inferTransactionKind(updatedTransaction) === "wallet_transfer"
  ) {
    if (!updatedTransaction.transferToWalletId)
      return { error: "Vui lòng chọn ví nhận tiền." };
    if (updatedTransaction.walletId === updatedTransaction.transferToWalletId) {
      return { error: "Ví chuyển và ví nhận không được trùng nhau." };
    }
  }

  const oldEffects = getTransactionEffects(oldTransaction);
  const newEffects = getTransactionEffects(updatedTransaction);
  if (oldEffects.length === 0 || newEffects.length === 0) {
    return { error: "Không xác định được ảnh hưởng ví của giao dịch." };
  }

  const row = toTransactionInsertRow(updatedTransaction, userId);

  // Finance Engine v2: reverse-old-effects + apply-new-effects + row update
  // all happen atomically inside update_finance_transaction. The function
  // also verifies (via p_expected_*) that the row still matches what this
  // client read as "old" — if another request changed it in between, this
  // call is rejected instead of silently reversing stale effects.
  const { error } = await supabase.rpc("update_finance_transaction", {
    p_id: updatedTransaction.id,
    p_type: row.type,
    p_amount: row.amount,
    p_category_id: row.categoryId,
    p_wallet_id: row.walletId,
    p_note: row.note,
    p_date: row.date,
    p_expected_amount: oldTransaction.amount,
    p_expected_wallet_id: oldTransaction.walletId,
    p_expected_type: oldTransaction.type,
    p_expected_transfer_to_wallet_id:
      oldTransaction.transferToWalletId ?? null,
    p_transfer_to_wallet_id: row.transferToWalletId ?? null,
    p_is_recurring: row.isRecurring ?? false,
    p_recurrence: row.recurrence ?? null,
    p_next_run_date: row.nextRunDate ?? null,
    p_transfer_fee: row.transfer_fee ?? null,
    p_exchange_rate: row.exchange_rate ?? null,
    p_transfer_reference: row.transfer_reference ?? null,
    p_transfer_reference_type: row.transfer_reference_type ?? null,
    p_source_type: row.source_type ?? null,
    p_destination_type: row.destination_type ?? null,
    p_old_effect_wallet_id_1: oldEffects[0].walletId,
    p_old_effect_delta_1: oldEffects[0].delta,
    p_old_effect_wallet_id_2: oldEffects[1]?.walletId ?? null,
    p_old_effect_delta_2: oldEffects[1]?.delta ?? null,
    p_new_effect_wallet_id_1: newEffects[0].walletId,
    p_new_effect_delta_1: newEffects[0].delta,
    p_new_effect_wallet_id_2: newEffects[1]?.walletId ?? null,
    p_new_effect_delta_2: newEffects[1]?.delta ?? null,
  });

  if (error) {
    console.error("[financeStorage] updateTransaction:", error.message);
    return { error: mapFinanceEngineError(error) };
  }

  return { error: null };
}


/**
 * RECURRING-MONEY-MANAGER-1: legacy schedule-metadata-only mutation.
 * Do NOT route this through update_finance_transaction: changing recurrence
 * metadata must never reverse/reapply an already-recorded Wallet effect.
 */
export async function updateTransactionRecurringSchedule(input: {
  transactionId: string;
  enabled: boolean;
  recurrence: Transaction["recurrence"] | null;
  nextRunDate: string | null;
}): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { data, error } = await supabase
    .from("transactions")
    .update({
      isRecurring: input.enabled,
      recurrence: input.recurrence,
      nextRunDate: input.nextRunDate,
    } as never)
    .eq("id", input.transactionId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error(
      "[financeStorage] updateTransactionRecurringSchedule:",
      error.message,
    );
    return { error: error.message };
  }
  if (!data) {
    return { error: "Không tìm thấy giao dịch cần cập nhật lịch định kỳ." };
  }
  return { error: null };
}

export async function deleteTransaction(
  transactionId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { data: transactionData, error: fetchErr } = await supabase
    .from("transactions")
    .select("*")
    .eq("id", transactionId)
    .eq("user_id", userId)
    .limit(1);

  if (fetchErr) {
    console.error(
      "[financeStorage] deleteTransaction – fetch:",
      fetchErr.message,
    );
    return { error: fetchErr.message };
  }

  const transaction = transactionData?.[0]
    ? fromTransactionRow(transactionData[0] as TransactionDbRow)
    : undefined;

  if (!transaction) {
    return { error: "Không tìm thấy giao dịch cần xóa." };
  }

  // Deleting this mirror through the generic transaction engine would credit/
  // debit the Wallet but leave savings.balance and saving_transactions intact.
  // Fail closed at the storage boundary even if a caller bypasses page UX.
  if (isSavingsManagedFinanceTransaction(transaction)) {
    return { error: SAVINGS_MANAGED_TRANSACTION_ERROR };
  }
  if (isInvestmentManagedTransaction(transaction)) {
    return { error: INVESTMENT_MANAGED_TRANSACTION_ERROR };
  }

  const effects = getTransactionEffects(transaction);

  // Finance Engine v2: reversing the wallet effect(s) and deleting the row
  // happen atomically inside delete_finance_transaction, with the same
  // optimistic conflict check as update (see there for the reasoning).
  const { error } = await supabase.rpc("delete_finance_transaction", {
    p_id: transactionId,
    p_expected_amount: transaction.amount,
    p_expected_wallet_id: transaction.walletId,
    p_expected_type: transaction.type,
    p_expected_transfer_to_wallet_id: transaction.transferToWalletId ?? null,
    p_effect_wallet_id_1: effects[0]?.walletId ?? null,
    p_effect_delta_1: effects[0]?.delta ?? null,
    p_effect_wallet_id_2: effects[1]?.walletId ?? null,
    p_effect_delta_2: effects[1]?.delta ?? null,
  });

  if (error) {
    console.error("[financeStorage] deleteTransaction:", error.message);
    return { error: mapFinanceEngineError(error) };
  }

  return { error: null };
}

// ─── Wallet CRUD ──────────────────────────────────────────────────────────────

export async function addWallet(
  wallet: Wallet,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("wallets")
    .insert(toWalletRow(wallet, userId));
  if (error) {
    console.error("[financeStorage] addWallet:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateWallet(
  updatedWallet: Wallet,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { data, error } = await supabase
    .from("wallets")
    // WALLET-RECONCILIATION-1: generic wallet edits own identity fields only.
    // Balance changes must use reconcileWalletBalance(), whose expected-balance
    // compare-and-set prevents stale UI from overwriting a concurrent mutation.
    .update({
      name: updatedWallet.name,
      type: updatedWallet.type,
    })
    .eq("id", updatedWallet.id)
    .eq("user_id", userId)
    // WALLET-IDENTITY-UPDATE-INTEGRITY-1: PostgREST can report no query error
    // even when an UPDATE matches zero rows. Require an identity receipt so the
    // UI never reports success for a missing/not-owned wallet.
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[financeStorage] updateWallet:", error.message);
    return { error: error.message };
  }
  if (!data || data.id !== updatedWallet.id) {
    console.error(
      "[financeStorage] updateWallet: mutation receipt missing or mismatched",
    );
    return {
      error: "Không thể xác nhận cập nhật ví. Vui lòng tải lại và thử lại.",
    };
  }
  return { error: null };
}

export type WalletReconciliationErrorCode =
  | "conflict"
  | "invalid"
  | "forbidden"
  | "not_found";

export type WalletReconciliationRecord = {
  id: string;
  userId: string;
  walletId: string;
  expectedBalance: number;
  actualBalance: number;
  difference: number;
  note: string | null;
  actorUserId: string;
  reconciledAt: string;
  balanceRevision?: number | null;
};

export type WalletReconciliationResult =
  | {
      error: null;
      previousBalance: number;
      actualBalance: number;
      difference: number;
      reconciliationId: string;
      reconciledAt: string;
    }
  | {
      error: string;
      code: WalletReconciliationErrorCode;
    };

function mapWalletReconciliationRow(
  row: Database["public"]["Tables"]["wallet_reconciliations"]["Row"],
): WalletReconciliationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    walletId: row.wallet_id,
    expectedBalance: Number(row.expected_balance),
    actualBalance: Number(row.actual_balance),
    difference: Number(row.difference),
    note: row.note,
    actorUserId: row.actor_user_id,
    reconciledAt: row.reconciled_at,
    balanceRevision: row.balance_revision ?? null,
  };
}

function mapWalletReconciliationError(error: { code?: string; message: string }) {
  switch (error.code) {
    case "MFR02":
      return {
        error:
          "Số dư ví đã thay đổi kể từ khi bạn mở đối soát. Hãy tải dữ liệu mới và thử lại.",
        code: "conflict" as const,
      };
    case "MFR03":
      return { error: "Không tìm thấy ví cần đối soát.", code: "not_found" as const };
    case "MFR06":
      return { error: "Bạn không có quyền đối soát ví này.", code: "forbidden" as const };
    case "MFR05":
      return {
        error: "Số dư thực tế đang trùng với MyFinance, không cần điều chỉnh.",
        code: "invalid" as const,
      };
    case "MFR04":
    case "MFR07":
      return { error: "Dữ liệu đối soát không hợp lệ.", code: "invalid" as const };
    default:
      return { error: error.message, code: "invalid" as const };
  }
}

export async function getWalletReconciliations(options: {
  walletId?: string;
  limit?: number;
} = {}): Promise<WalletReconciliationRecord[]> {
  const userId = await getAuthUserId();
  if (!userId) throw new Error(ERR_NO_AUTH);

  const limit = Math.min(200, Math.max(1, Math.floor(options.limit ?? 100)));
  let query = supabase
    .from("wallet_reconciliations")
    .select(
      "id,user_id,wallet_id,expected_balance,actual_balance,difference,note,actor_user_id,reconciled_at,created_at,balance_revision",
      { count: "exact" },
    )
    .eq("user_id", userId)
    .order("reconciled_at", { ascending: false })
    .order("id", { ascending: false });

  if (options.walletId) query = query.eq("wallet_id", options.walletId);

  const { data, error } = await readCompleteRows(query, { limit });
  if (error) {
    console.error("[financeStorage] getWalletReconciliations:", error.message);
    throw new Error("Không thể tải lịch sử đối soát ví.");
  }

  return (data ?? []).map(mapWalletReconciliationRow);
}

/**
 * WALLET-RECONCILIATION-COVERAGE-SSOT-1
 *
 * Reads one authoritative latest receipt per wallet. This intentionally uses
 * the dedicated server read model instead of the recent-history query, whose
 * limit is a presentation concern and must never define coverage semantics.
 */
export async function getWalletReconciliationCoverage(): Promise<
  WalletReconciliationRecord[]
> {
  const userId = await getAuthUserId();
  if (!userId) throw new Error(ERR_NO_AUTH);

  const { data, error } = await readCompleteRows(
    supabase.rpc("get_wallet_reconciliation_coverage", undefined, { count: "exact" })
      .order("wallet_id", { ascending: true }),
  );

  if (error) {
    console.error(
      "[financeStorage] getWalletReconciliationCoverage:",
      error.message,
    );
    throw new Error("Kh\u00f4ng th\u1ec3 t\u1ea3i tr\u1ea1ng th\u00e1i \u0111\u1ed1i so\u00e1t v\u00ed.");
  }

  return ((data ?? []) as Database["public"]["Tables"]["wallet_reconciliations"]["Row"][]).map(mapWalletReconciliationRow);
}

export async function reconcileWalletBalance(input: {
  walletId: string;
  expectedBalance: number;
  actualBalance: number;
  note?: string | null;
}): Promise<WalletReconciliationResult> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH, code: "invalid" };

  const expectedBalance = Number(input.expectedBalance);
  const actualBalance = Number(input.actualBalance);
  const note = input.note?.trim() || null;

  if (
    !input.walletId ||
    !Number.isFinite(expectedBalance) ||
    !Number.isFinite(actualBalance) ||
    actualBalance < 0 ||
    (note?.length ?? 0) > 500
  ) {
    return { error: "Số dư đối soát không hợp lệ.", code: "invalid" };
  }
  // Equal balances are legitimate confirmations. The server inserts a
  // zero-difference receipt WITHOUT updating wallets.balance.
  const { data, error } = await supabase.rpc("reconcile_wallet_balance_atomic", {
    p_wallet_id: input.walletId,
    p_expected_balance: expectedBalance,
    p_actual_balance: actualBalance,
    p_note: note,
  });

  if (error) {
    console.error("[financeStorage] reconcileWalletBalance:", error.message);
    return mapWalletReconciliationError(error);
  }

  const row = data?.[0];
  if (!row) {
    return {
      error: "Không nhận được receipt đối soát từ máy chủ.",
      code: "invalid",
    };
  }

  return {
    error: null,
    previousBalance: Number(row.expected_balance),
    actualBalance: Number(row.actual_balance),
    difference: Number(row.difference),
    reconciliationId: row.id,
    reconciledAt: row.reconciled_at,
  };
}
export type WalletDeleteErrorCode = "referenced" | "not_found";

type WalletDeleteResult = {
  error: string | null;
  code?: WalletDeleteErrorCode;
};

function mapWalletDeleteError(error: {
  code?: string;
  message: string;
}): WalletDeleteResult {
  switch (error.code) {
    case "MFW01":
      return { error: ERR_NO_AUTH };
    case "MFW02":
    // Existing/legacy FK backstop. The RPC normally converts this to MFW02,
    // but keeping 23503 here makes the client safe against deployment drift.
    case "23503":
      return {
        error:
          "Không thể xóa ví vì vẫn còn dữ liệu tài chính liên kết. Hãy xóa hoặc chuyển các liên kết trước.",
        code: "referenced",
      };
    case "MFW03":
      return { error: "Không tìm thấy ví cần xóa.", code: "not_found" };
    case "PGRST202":
      // Fail closed: never fall back to a direct table DELETE because that
      // would reopen the check-then-delete race WALLETS-INTEGRITY-2 removes.
      return {
        error:
          "Không thể xóa ví an toàn lúc này. Vui lòng thử lại sau.",
      };
    default:
      return { error: error.message };
  }
}

export async function deleteWallet(
  walletId: string,
): Promise<WalletDeleteResult> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // WALLETS-INTEGRITY-2: the authoritative dependency check and DELETE now
  // live in one PostgreSQL transaction. There is intentionally no direct
  // table-delete fallback here: if the RPC is unavailable,
  // deletion must fail closed rather than re-introduce the old race window.
  const { error } = await supabase.rpc("delete_wallet_atomic", {
    p_wallet_id: walletId,
  });

  if (error) {
    console.error("[financeStorage] deleteWallet:", error.message);
    return mapWalletDeleteError(error);
  }

  return { error: null };
}

/**
 * Lightweight UX preflight for wallet deletion. Uses head-only exact counts
 * (no rows transferred) instead of downloading full financial history.
 *
 * This check is NOT the correctness boundary: references can appear after it
 * returns. `delete_wallet_atomic` re-checks the same domains after locking the
 * wallet row, while DB foreign keys provide an independent final backstop.
 */
export async function hasWalletReferences(
  walletId: string,
): Promise<{ hasReferences: boolean; error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { hasReferences: false, error: ERR_NO_AUTH };

  const [
    sourceResult,
    destinationResult,
    forexResult,
    savingsResult,
    savingTransactionsResult,
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("walletId", walletId),
    supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("transferToWalletId", walletId),
    supabase
      .from("forex_cash_transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("wallet_id", walletId),
    supabase
      .from("savings")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("wallet_id", walletId),
    supabase
      .from("saving_transactions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("wallet_id", walletId),
  ]);

  const results = [
    sourceResult,
    destinationResult,
    forexResult,
    savingsResult,
    savingTransactionsResult,
  ];
  const firstError = results.find((result) => result.error)?.error;
  if (firstError) {
    console.error("[financeStorage] hasWalletReferences:", firstError.message);
    return { hasReferences: false, error: firstError.message };
  }

  const hasReferences = results.some((result) => (result.count ?? 0) > 0);
  return { hasReferences, error: null };
}

/**
 * Narrow-projection, all-time read used only to compute the per-wallet
 * "linked transaction count" shown on wallet cards. Selects just the two id
 * columns needed for counting instead of full transaction rows (amount,
 * category, note, date, transfer metadata, ...), so it stays cheap even
 * across a full transaction history.
 */
export type TransactionWalletLink = {
  walletId: string;
  transferToWalletId: string | null;
  transferReference?: string;
  transferReferenceType?: string;
};

type TransactionWalletLinkDbRow = {
  walletId: string;
  transferToWalletId: string | null;
  transfer_reference?: string | null;
  transfer_reference_type?: string | null;
};

export async function getTransactionWalletLinks(): Promise<
  TransactionWalletLink[]
> {
  if (LOCAL_UI_MODE) {
    return getLocalUiDemoData().transactions.map((transaction) => ({
      walletId: transaction.walletId,
      transferToWalletId: transaction.transferToWalletId ?? null,
      ...(transaction.transferReference
        ? { transferReference: transaction.transferReference }
        : {}),
      ...(transaction.transferReferenceType
        ? { transferReferenceType: transaction.transferReferenceType }
        : {}),
    }));
  }

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("transactions")
    .select(
      "id,walletId, transferToWalletId, transfer_reference, transfer_reference_type", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));

  if (error) {
    console.error("[financeStorage] getTransactionWalletLinks:", error.message);
    throw new Error(error.message);
  }

  return ((data ?? []) as TransactionWalletLinkDbRow[]).map((row) => ({
    walletId: row.walletId,
    transferToWalletId: row.transferToWalletId,
    ...(row.transfer_reference
      ? { transferReference: row.transfer_reference }
      : {}),
    ...(row.transfer_reference_type
      ? { transferReferenceType: row.transfer_reference_type }
      : {}),
  }));
}

/** Same narrow-projection intent as getTransactionWalletLinks, for Forex cash. */
export async function getForexCashWalletLinks(): Promise<
  { walletId: string }[]
> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("forex_cash_transactions")
    .select("id,wallet_id", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));

  if (error) {
    console.error("[financeStorage] getForexCashWalletLinks:", error.message);
    throw new Error(error.message);
  }

  return ((data ?? []) as { wallet_id: string }[]).map((row) => ({
    walletId: row.wallet_id,
  }));
}

export async function getSavingTransactionWalletLinks(): Promise<
  { walletId: string; savingId: string }[]
> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("saving_transactions")
    .select("id,saving_id,wallet_id", { count: "exact" })
    .eq("user_id", userId)
    .order("id", { ascending: true }));

  if (error) {
    console.error(
      "[financeStorage] getSavingTransactionWalletLinks:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as { saving_id: string; wallet_id: string | null }[])
    .filter(
      (row): row is { saving_id: string; wallet_id: string } =>
        Boolean(row.wallet_id),
    )
    .map((row) => ({
      walletId: row.wallet_id,
      savingId: row.saving_id,
    }));
}

// ─── Finance Engine v3: Savings Atomic Money Movement ──────────────────────
//
// See supabase/finance-engine-3-savings-atomic.sql. Both RPCs return a
// single row combining the updated saving/wallet/ledger state, so callers
// never need to guess what the resulting balances are.

export type SavingMovementType = "deposit" | "withdraw" | "settlement";

export type SavingAccountRow = {
  id: string;
  user_id?: string | null;
  name: string;
  type: string;
  balance: number;
  wallet_id: string | null;
  interest_rate: number | null;
  maturity_date: string | null;
  notes: string | null;
  created_at?: string;
  updated_at?: string;
};

export type SavingTransactionRow = {
  id: string;
  saving_id: string;
  user_id?: string | null;
  type: string;
  amount: number;
  wallet_id?: string | null;
  transaction_date: string;
  note: string | null;
  created_at?: string;
};

export async function getSavingTransactionsInRange(
  startDate: string,
  endDate: string,
): Promise<SavingTransactionRow[]> {
  if (LOCAL_UI_MODE) return [];

  const userId = await getAuthUserId();
  if (!userId) return [];

  const { data, error } = await readCompleteRows(supabase
    .from("saving_transactions")
    .select("id,saving_id,type,amount,wallet_id,transaction_date,note,created_at", { count: "exact" })
    .eq("user_id", userId)
    .gte("transaction_date", startDate)
    .lte("transaction_date", endDate)
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true }));

  if (error) {
    console.error(
      "[financeStorage] getSavingTransactionsInRange:",
      error.message,
    );
    throw new Error(error.message);
  }

  return ((data ?? []) as Array<Omit<SavingTransactionRow, "amount"> & {
    amount: number | string | null;
  }>).map((row) => ({
    ...row,
    amount: Number(row.amount ?? 0),
  }));
}

export type SavingInternalTransferResult = {
  sourceSaving: SavingAccountRow;
  destinationSaving: SavingAccountRow;
  sourceTransaction: SavingTransactionRow;
  destinationTransaction: SavingTransactionRow;
  transferReference: string;
};

type SavingInternalTransferRpcRow = {
  source_saving: SavingAccountRow;
  destination_saving: SavingAccountRow;
  source_transaction: SavingTransactionRow;
  destination_transaction: SavingTransactionRow;
  transfer_reference: string;
};
export type SavingMovementResult = {
  saving: SavingAccountRow;
  wallet: Wallet;
  savingTransaction: SavingTransactionRow;
};

type SavingMovementRpcRow = {
  saving: SavingAccountRow;
  wallet: { id: string; name: string; type: Wallet["type"]; balance: number };
  saving_transaction: SavingTransactionRow;
};

/**
 * Maps the custom SQLSTATEs raised by create_saving_account/
 * create_saving_movement (see supabase/finance-engine-3-savings-atomic.sql)
 * to user-facing Vietnamese messages. Falls through to
 * mapFinanceEngineError for MFE* codes surfaced by the nested
 * create_finance_transaction call inside create_saving_movement.
 */
function mapSavingsEngineError(error: { code?: string; message: string }) {
  switch (error.code) {
    case "MFS01":
      return ERR_NO_AUTH;
    case "MFS02":
      return "Số dư tiết kiệm không đủ để thực hiện thao tác này.";
    case "MFS03":
      return "Không tìm thấy khoản tiết kiệm hoặc ví liên quan.";
    case "MFS04":
      return "Dữ liệu giao dịch tiết kiệm không hợp lệ.";
    case "MFS05":
      return "Số dư ví không đủ để tạo khoản tiết kiệm.";
    case "MFS06":
      return "Khoản tiết kiệm vẫn còn số dư. Vui lòng rút hết hoặc tất toán trước khi xóa.";
    case "MFS07":
      return "Khoản tiết kiệm nguồn và khoản đích phải khác nhau.";
    default:
      return mapFinanceEngineError(error);
  }
}

function fromSavingMovementRpcRow(row: SavingMovementRpcRow): SavingMovementResult {
  return {
    saving: row.saving,
    wallet: {
      id: row.wallet.id,
      name: row.wallet.name,
      type: row.wallet.type,
      balance: Number(row.wallet.balance),
    },
    savingTransaction: row.saving_transaction,
  };
}

/**
 * Atomically creates a new saving account funded by an initial deposit —
 * wallet debit, saving row, and initial-deposit ledger row all commit or
 * roll back together. Does not create a row in the main "transactions"
 * table (matches existing product behavior — see the SQL migration header).
 */
export async function createSavingAccount(input: {
  id: string;
  name: string;
  type: string;
  balance: number;
  walletId: string;
  savingTransactionId: string;
  transactionDate: string;
  interestRate?: number | null;
  maturityDate?: string | null;
  notes?: string | null;
}): Promise<{ data: SavingMovementResult | null; error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { data: null, error: ERR_NO_AUTH };

  const { data, error } = await supabase.rpc("create_saving_account", {
    p_saving_id: input.id,
    p_name: input.name,
    p_type: input.type,
    p_balance: input.balance,
    p_wallet_id: input.walletId,
    p_saving_transaction_id: input.savingTransactionId,
    p_transaction_date: input.transactionDate,
    p_interest_rate: input.interestRate ?? null,
    p_maturity_date: input.maturityDate ?? null,
    p_notes: input.notes ?? null,
  });

  if (error) {
    console.error("[financeStorage] createSavingAccount:", error.message);
    return { data: null, error: mapSavingsEngineError(error) };
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | SavingMovementRpcRow
    | undefined;
  if (!row) {
    return { data: null, error: "Không nhận được phản hồi từ máy chủ." };
  }

  return { data: fromSavingMovementRpcRow(row), error: null };
}

/**
 * Atomically records a deposit, withdrawal, or settlement on an EXISTING
 * saving — wallet mutation, main "transactions" ledger row (via the nested
 * create_finance_transaction call), savings.balance mutation, and the
 * saving_transactions ledger row all commit or roll back together.
 *
 * For `type: "settlement"`, the amount actually moved is always the
 * account's authoritative server-side balance, not `input.amount` — see the
 * SQL migration header for why.
 */
export async function createSavingMovement(input: {
  savingId: string;
  walletId: string;
  type: SavingMovementType;
  amount: number;
  note: string;
  transactionDate: string;
  savingTransactionId: string;
  financeTransactionId: string;
}): Promise<{ data: SavingMovementResult | null; error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { data: null, error: ERR_NO_AUTH };

  const { data, error } = await supabase.rpc("create_saving_movement", {
    p_saving_id: input.savingId,
    p_wallet_id: input.walletId,
    p_type: input.type,
    p_amount: input.amount,
    p_note: input.note,
    p_transaction_date: input.transactionDate,
    p_saving_transaction_id: input.savingTransactionId,
    p_finance_transaction_id: input.financeTransactionId,
  });

  if (error) {
    console.error("[financeStorage] createSavingMovement:", error.message);
    return { data: null, error: mapSavingsEngineError(error) };
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | SavingMovementRpcRow
    | undefined;
  if (!row) {
    return { data: null, error: "Không nhận được phản hồi từ máy chủ." };
  }

  return { data: fromSavingMovementRpcRow(row), error: null };
}

/**
 * Atomically transfers value from one saving account to another.
 * No wallet mutation and no main transactions row are created.
 */
export async function createSavingInternalTransfer(input: {
  sourceSavingId: string;
  destinationSavingId: string;
  amount: number;
  transactionDate: string;
  sourceTransactionId: string;
  destinationTransactionId: string;
  note?: string | null;
}): Promise<{ data: SavingInternalTransferResult | null; error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { data: null, error: ERR_NO_AUTH };

  const { data, error } = await supabase.rpc("transfer_saving_balance", {
    p_source_saving_id: input.sourceSavingId,
    p_destination_saving_id: input.destinationSavingId,
    p_amount: input.amount,
    p_transaction_date: input.transactionDate,
    p_source_transaction_id: input.sourceTransactionId,
    p_destination_transaction_id: input.destinationTransactionId,
    p_note: input.note ?? null,
  });

  if (error) {
    console.error("[financeStorage] createSavingInternalTransfer:", error.message);
    return { data: null, error: mapSavingsEngineError(error) };
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | SavingInternalTransferRpcRow
    | undefined;

  if (!row) {
    return { data: null, error: "Không nhận được phản hồi từ máy chủ." };
  }

  return {
    data: {
      sourceSaving: row.source_saving,
      destinationSaving: row.destination_saving,
      sourceTransaction: row.source_transaction,
      destinationTransaction: row.destination_transaction,
      transferReference: row.transfer_reference,
    },
    error: null,
  };
}
/**
 * Atomically deletes a saving account and its saving_transactions ledger —
 * but only when the RPC's own server-side, locked read of its balance is
 * exactly zero (MFS06 otherwise). This is the authoritative check; any
 * client-side `balance > 0` guard is UX convenience only and must not be
 * relied on for correctness.
 */
export async function deleteSavingAccount(
  savingId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { error } = await supabase.rpc("delete_saving_account", {
    p_saving_id: savingId,
  });

  if (error) {
    console.error("[financeStorage] deleteSavingAccount:", error.message);
    return { error: mapSavingsEngineError(error) };
  }

  return { error: null };
}

function mapCategoryIntegrityError(error: {
  code?: string;
  message: string;
}) {
  if (error.code === "MFC02" || error.code === "23503") {
    return "Không thể xóa danh mục vì vẫn còn giao dịch hoặc ngân sách liên kết. Hãy xóa hoặc chuyển các liên kết trước.";
  }
  if (error.code === "MFC03") {
    return "Không tìm thấy danh mục cần xóa.";
  }
  if (error.code === "MFC01") return ERR_NO_AUTH;
  return error.message;
}

function mapBudgetCategoryIntegrityError(error: {
  code?: string;
  message: string;
}) {
  if (error.code === "23503") {
    return "Danh mục của ngân sách không tồn tại hoặc không thuộc tài khoản hiện tại.";
  }
  if (error.code === "23505") {
    return "Danh mục này đã có ngân sách trong tháng đã chọn.";
  }
  return error.message;
}

// ─── Category CRUD ────────────────────────────────────────────────────────────

export async function addCategory(
  category: Category,
): Promise<{ error: string | null }> {
  if (isLegacyFutureAllocationCategoryId(category.id)) {
    return {
      error:
        "Danh mục demo Tiết kiệm/Đầu tư đã bị loại bỏ. Hãy dùng module Tiết kiệm hoặc Đầu tư.",
    };
  }

  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("categories")
    .insert(toCategoryInsertRow(category, userId) as never);
  if (error) {
    console.error("[financeStorage] addCategory:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateCategory(
  updatedCategory: Category,
): Promise<{ error: string | null }> {
  if (isLegacyFutureAllocationCategoryId(updatedCategory.id)) {
    return {
      error:
        "Danh mục demo Tiết kiệm/Đầu tư đã bị loại bỏ. Hãy dùng module Tiết kiệm hoặc Đầu tư.",
    };
  }

  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("categories")
    .update(toCategoryRow(updatedCategory) as never)
    .eq("id", updatedCategory.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[financeStorage] updateCategory:", error.message);
    return { error: error.message };
  }
  return { error: null };
}


/**
 * RECURRING-MONEY-MANAGER-1: schedule-metadata-only mutation.
 * This intentionally does not touch transactions or Wallet balances. Pausing
 * preserves the schedule fields so the manager can resume without asking the
 * user to rebuild the plan; removing a schedule passes null metadata instead.
 */
export async function updateCategoryRecurringSchedule(input: {
  categoryId: string;
  enabled: boolean;
  recurrence: Category["recurrence"] | null;
  amount: number | null;
  walletId: string | null;
  nextRunDate: string | null;
}): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { data, error } = await supabase
    .from("categories")
    .update({
      is_recurring: input.enabled,
      recurrence: input.recurrence,
      default_amount: input.amount,
      default_wallet_id: input.walletId,
      next_run_date: input.nextRunDate,
    } as never)
    .eq("id", input.categoryId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error(
      "[financeStorage] updateCategoryRecurringSchedule:",
      error.message,
    );
    return { error: error.message };
  }
  if (!data) {
    return { error: "Không tìm thấy danh mục cần cập nhật lịch định kỳ." };
  }
  return { error: null };
}

export async function deleteCategory(
  categoryId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // DATA-INTEGRITY-2: transaction/budget dependency checks and deletion are
  // one server-side lock/check/delete boundary. The Categories UI still does
  // a preflight for fast feedback, but correctness never depends on that
  // inherently-racy client snapshot.
  const { error } = await supabase.rpc("delete_category_atomic", {
    p_category_id: categoryId,
  });
  if (error) {
    console.error("[financeStorage] deleteCategory:", error.message);
    return { error: mapCategoryIntegrityError(error) };
  }
  return { error: null };
}

// ─── Budget CRUD ──────────────────────────────────────────────────────────────

export async function addBudget(
  budget: Budget,
): Promise<{ error: string | null }> {
  if (isLegacyFutureAllocationCategoryId(budget.categoryId)) {
    return {
      error: "Không thể tạo ngân sách cho danh mục demo đã bị loại bỏ.",
    };
  }

  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("budgets")
    .insert(toBudgetRow(budget, userId));
  if (error) {
    console.error("[financeStorage] addBudget:", error.message);
    return { error: mapBudgetCategoryIntegrityError(error) };
  }
  return { error: null };
}

export async function clonePreviousMonthBudgets(
  targetMonth: string,
): Promise<{ cloned: number; error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { cloned: 0, error: ERR_NO_AUTH };

  const { data, error } = await supabase.rpc(
    "clone_previous_month_budgets_atomic",
    { p_target_month: targetMonth },
  );

  if (error) {
    console.error(
      "[financeStorage] clonePreviousMonthBudgets:",
      error.message,
    );
    if (error.code === "MFBG1") {
      return { cloned: 0, error: ERR_NO_AUTH };
    }
    if (error.code === "MFBG2") {
      return { cloned: 0, error: "Tháng ngân sách không hợp lệ." };
    }
    return {
      cloned: 0,
      error: mapBudgetCategoryIntegrityError(error),
    };
  }

  if (
    !isRecord(data) ||
    data.verified !== true ||
    typeof data.cloned !== "number" ||
    !Number.isSafeInteger(data.cloned) ||
    data.cloned < 0 ||
    data.target_month !== targetMonth
  ) {
    console.error(
      "[financeStorage] clonePreviousMonthBudgets returned an invalid receipt:",
      data,
    );
    return {
      cloned: 0,
      error:
        "Máy chủ chưa xác nhận kết quả sao chép ngân sách. Vui lòng tải lại trước khi thử lại.",
    };
  }

  return { cloned: data.cloned, error: null };
}

export async function updateBudget(
  updatedBudget: Budget,
): Promise<{ error: string | null }> {
  if (isLegacyFutureAllocationCategoryId(updatedBudget.categoryId)) {
    return {
      error: "Không thể cập nhật ngân sách cho danh mục demo đã bị loại bỏ.",
    };
  }

  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { data, error } = await supabase
    .from("budgets")
    .update({
      categoryId: updatedBudget.categoryId,
      month: updatedBudget.month,
      limitAmount: updatedBudget.limitAmount,
    })
    .eq("id", updatedBudget.id)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[financeStorage] updateBudget:", error.message);
    return { error: mapBudgetCategoryIntegrityError(error) };
  }
  if (!data || data.id !== updatedBudget.id) {
    console.error(
      "[financeStorage] updateBudget: mutation receipt missing or mismatched",
    );
    return {
      error: "Không thể xác nhận cập nhật ngân sách. Vui lòng tải lại và thử lại.",
    };
  }
  return { error: null };
}

export async function deleteBudget(
  budgetId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { data, error } = await supabase
    .from("budgets")
    .delete()
    .eq("id", budgetId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[financeStorage] deleteBudget:", error.message);
    return { error: error.message };
  }
  if (!data || data.id !== budgetId) {
    console.error(
      "[financeStorage] deleteBudget: mutation receipt missing or mismatched",
    );
    return {
      error: "Không thể xác nhận xóa ngân sách. Vui lòng tải lại và thử lại.",
    };
  }
  return { error: null };
}

// ─── Goal CRUD ────────────────────────────────────────────────────────────────

export async function addGoal(goal: Goal): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("goals")
    .insert(toGoalInsertRow(goal, userId) as never);
  if (error) {
    console.error("[financeStorage] addGoal:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateGoal(
  updatedGoal: Goal,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("goals")
    .update(toGoalRow(updatedGoal) as never)
    .eq("id", updatedGoal.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[financeStorage] updateGoal:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function deleteGoal(
  goalId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("goals")
    .delete()
    .eq("id", goalId)
    .eq("user_id", userId);
  if (error) {
    console.error("[financeStorage] deleteGoal:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

// ─── Debt CRUD ────────────────────────────────────────────────────────────────

export async function addDebt(debt: Debt): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("debts")
    .insert(toDebtRow(debt, userId));
  if (error) {
    console.error("[financeStorage] addDebt:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateDebt(
  updatedDebt: Debt,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("debts")
    .update(toDebtRow(updatedDebt, userId))
    .eq("id", updatedDebt.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[financeStorage] updateDebt:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function deleteDebt(
  debtId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("debts")
    .delete()
    .eq("id", debtId)
    .eq("user_id", userId);
  if (error) {
    console.error("[financeStorage] deleteDebt:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

// ─── Investment CRUD ──────────────────────────────────────────────────────────

export async function addInvestment(
  investment: Investment,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };
  const { error } = await supabase
    .from("investments")
    .insert(toInvestmentRow(investment, userId));
  if (error) {
    console.error("[financeStorage] addInvestment:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateInvestment(
  updatedInvestment: Investment,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { error } = await supabase.rpc("update_investment_snapshot_atomic", {
    p_investment_id: updatedInvestment.id,
    p_name: updatedInvestment.name,
    p_type: updatedInvestment.type,
    p_symbol: updatedInvestment.symbol ?? null,
    p_invested_amount: updatedInvestment.investedAmount,
    p_current_value: updatedInvestment.currentValue,
    p_purchase_date: updatedInvestment.purchaseDate ?? null,
    p_notes: updatedInvestment.notes ?? null,
  });

  if (error) {
    console.error("[financeStorage] updateInvestment:", error.message);
    return { error: mapInvestmentCapitalFlowError(error) };
  }
  return { error: null };
}

function mapInvestmentCapitalFlowError(error: {
  code?: string;
  message: string;
}) {
  switch (error.code) {
    case "MFI01":
      return ERR_NO_AUTH;
    case "MFI02":
      return "Không tìm thấy khoản đầu tư.";
    case "MFI03":
      return "Không tìm thấy ví nguồn/đích.";
    case "MFI04":
      return "Dữ liệu nạp/rút vốn đầu tư không hợp lệ.";
    case "MFI05":
    case "23514":
      return "Số dư ví không đủ để nạp vốn đầu tư.";
    case "MFI06":
      return "Vốn hoặc giá trị hiện tại của khoản đầu tư không đủ để rút số tiền này.";
    case "MFI07":
      return "Không thể xóa khoản đầu tư đã có lịch sử nạp/rút vốn. Hãy giữ khoản đầu tư để bảo toàn lịch sử tài chính.";
    case "MFI08":
      return "Vốn đầu tư đã được quản lý bởi lịch sử nạp/rút vốn. Hãy dùng Nạp vốn hoặc Rút vốn để điều chỉnh.";
    case "PGRST202":
      return "Máy chủ chưa có chức năng dòng vốn đầu tư. Vui lòng áp dụng migration INVESTMENT-CAPITAL-FLOW-SSOT-1.";
    default:
      return error.message;
  }
}

export async function createInvestmentCapitalMovement(input: {
  transactionId: string;
  investmentId: string;
  walletId: string;
  type: "deposit" | "withdraw";
  amount: number;
  date: string;
  note?: string | null;
}): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const amount = Number(input.amount);
  if (
    !input.transactionId ||
    !input.investmentId ||
    !input.walletId ||
    (input.type !== "deposit" && input.type !== "withdraw") ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.date)
  ) {
    return { error: "Dữ liệu nạp/rút vốn đầu tư không hợp lệ." };
  }

  const { error } = await supabase.rpc("create_investment_capital_movement", {
    p_transaction_id: input.transactionId,
    p_investment_id: input.investmentId,
    p_wallet_id: input.walletId,
    p_type: input.type,
    p_amount: amount,
    p_transaction_date: input.date,
    p_note: input.note?.trim() || null,
  });

  if (error) {
    console.error(
      "[financeStorage] createInvestmentCapitalMovement:",
      error.message,
    );
    return { error: mapInvestmentCapitalFlowError(error) };
  }

  return { error: null };
}

export async function deleteInvestment(
  investmentId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { error } = await supabase.rpc("delete_investment_atomic", {
    p_investment_id: investmentId,
  });
  if (error) {
    console.error("[financeStorage] deleteInvestment:", error.message);
    return { error: mapInvestmentCapitalFlowError(error) };
  }
  return { error: null };
}

// ─── Forex Account CRUD ──────────────────────────────────────────────────────

export async function addForexAccount(
  account: ForexAccount,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // FOREX-BALANCE-ASOF-1B: account creation and its initial Balance snapshot
  // are one PostgreSQL transaction. Do not fall back to direct table writes.
  const { error } = await supabase.rpc("create_forex_account_atomic", {
    p_id: account.id,
    p_name: account.name,
    p_broker: account.broker,
    p_account_number: account.accountNumber ?? null,
    p_currency: account.currency,
    p_status: account.status,
    p_opened_at: account.openedAt ?? null,
    p_notes: account.notes ?? null,
    p_current_equity: account.currentEquity ?? null,
  });

  if (error) {
    console.error("[financeStorage] addForexAccount:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateForexAccount(
  account: ForexAccount,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // FOREX-BALANCE-ASOF-1B: manual Balance changes must append a snapshot in
  // the same PostgreSQL transaction as the forex_accounts update.
  const { error } = await supabase.rpc("update_forex_account_atomic", {
    p_id: account.id,
    p_name: account.name,
    p_broker: account.broker,
    p_account_number: account.accountNumber ?? null,
    p_currency: account.currency,
    p_status: account.status,
    p_opened_at: account.openedAt ?? null,
    p_notes: account.notes ?? null,
    p_current_equity: account.currentEquity ?? null,
  });

  if (error) {
    console.error("[financeStorage] updateForexAccount:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function deleteForexAccount(
  accountId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  // DATA-INTEGRITY-2: deleting an account must reverse every linked cash
  // movement and delete the account in one PostgreSQL transaction. Never
  // expose a direct-table fallback here.
  const { error } = await supabase.rpc("delete_forex_account_atomic", {
    p_account_id: accountId,
  });

  if (error) {
    console.error("[financeStorage] deleteForexAccount:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

// ─── Forex Cash Transaction CRUD ────────────────────────────────────────────

export async function addForexCashTransaction(
  transaction: ForexCashTransaction,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { error } = await supabase.rpc("create_forex_cash_transaction", {
    p_id: transaction.id,
    p_forex_account_id: transaction.forexAccountId,
    p_wallet_id: transaction.walletId,
    p_type: transaction.type,
    p_amount: transaction.amount,
    p_currency: "VND",
    p_fee: transaction.fee ?? 0,
    p_transaction_date: transaction.transactionDate,
    p_transaction_time: transaction.transactionTime,
    p_notes: transaction.notes ?? null,
  });

  if (error) {
    console.error("[financeStorage] addForexCashTransaction:", error.message);
    return { error: error.message };
  }
  return { error: null };
}

export async function updateForexCashTransaction(
  transaction: ForexCashTransaction,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { error } = await supabase.rpc("update_forex_cash_transaction", {
    p_id: transaction.id,
    p_forex_account_id: transaction.forexAccountId,
    p_wallet_id: transaction.walletId,
    p_type: transaction.type,
    p_amount: transaction.amount,
    p_currency: "VND",
    p_fee: transaction.fee ?? 0,
    p_transaction_date: transaction.transactionDate,
    p_transaction_time: transaction.transactionTime,
    p_notes: transaction.notes ?? null,
  });

  if (error) {
    console.error(
      "[financeStorage] updateForexCashTransaction:",
      error.message,
    );
    return { error: error.message };
  }
  return { error: null };
}

export async function deleteForexCashTransaction(
  transactionId: string,
): Promise<{ error: string | null }> {
  const userId = await getAuthUserId();
  if (!userId) return { error: ERR_NO_AUTH };

  const { error } = await supabase.rpc("delete_forex_cash_transaction", {
    p_id: transactionId,
  });

  if (error) {
    console.error(
      "[financeStorage] deleteForexCashTransaction:",
      error.message,
    );
    return { error: error.message };
  }
  return { error: null };
}

// ─── INV-4.3 Forex read-model helpers ───────────────────────────────────────

export function calculateForexCashBalance(
  transactions: ForexCashTransaction[],
): number {
  return transactions.reduce((total, transaction) => {
    const amount = Math.max(0, Number(transaction.amount) || 0);
    return total + (transaction.type === "deposit" ? amount : -amount);
  }, 0);
}

export function calculateForexCashFees(
  transactions: ForexCashTransaction[],
): number {
  return transactions.reduce(
    (total, transaction) => total + Math.max(0, Number(transaction.fee) || 0),
    0,
  );
}
