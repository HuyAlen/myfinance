/**
 * Browser performance acceptance only. Full release still requires independently
 * reviewed CI, financial mutation/scope evidence and database query evidence.
 * No balances, account IDs, credentials or network URLs in the result.
 */
// P6 active-route gate; P5 main includes the retired route redirect.
export const BASELINE_SHA = "cdcfbedb15205fa787902daae9bcc931f54ec03d";
export const MIN_RUNS = 10;
export const REQUIRED_CASES = [
  "dashboard", "quick-record", "transactions", "wallets", "savings", "investments",
  "forex", "debts", "goals", "budgets", "reports", "recurring", "ai-insights",
  "settings", "categories", "activity", "help",
] as const;
export const PROFILES = ["desktop", "mobile"] as const;
export const MODES = ["cold", "warm"] as const;
export type BrowserSample = {
  variant: "baseline" | "candidate";
  profile: typeof PROFILES[number];
  mode: typeof MODES[number];
  caseId: typeof REQUIRED_CASES[number];
  firstReadyMs: number;
  allReadyMs: number;
  readCount: number;
  overlappingDuplicateReads: number;
  transferredBytes: number;
  longTaskMs: number;
  parity: boolean;
  errors: number;
};
export type BrowserEvidence = {
  baselineSha: string;
  candidateSha: string;
  fixtureId: string;
  samples: BrowserSample[];
};
const numericFields = [
  "firstReadyMs", "allReadyMs", "readCount", "overlappingDuplicateReads",
  "transferredBytes", "longTaskMs", "errors",
] as const;
export function percentile(values: readonly number[], p: number): number {
  if (!values.length || !Number.isFinite(p) || p <= 0 || p > 1 ||
      values.some(v => !Number.isFinite(v) || v < 0)) {
    throw new Error("Invalid percentile input");
  }
  const ordered = [...values].sort((a,b) => a-b);
  return ordered[Math.ceil(p * ordered.length) - 1];
}
export function evaluateBrowserEvidence(evidence: BrowserEvidence, expectedCandidateSha: string) {
  const blockers: string[] = [];
  const summaries: Record<string, {
    runs: number; firstReadyMedian: number; firstReadyP95: number;
    allReadyMedian: number; allReadyP95: number; readCountMedian: number;
    transferredBytesMedian: number; longTaskP95: number;
  }> = {};
  if (!/^[0-9a-f]{40}$/.test(expectedCandidateSha) ||
      evidence.baselineSha !== BASELINE_SHA ||
      evidence.candidateSha !== expectedCandidateSha ||
      evidence.candidateSha === evidence.baselineSha) blockers.push("Commit identity mismatch");
  if (!evidence.fixtureId || evidence.fixtureId.trim().length < 3) blockers.push("Missing fixture identity");
  let baselineDuplicates = 0;
  let candidateDuplicates = 0;
  for (const row of evidence.samples) {
    if (!["baseline","candidate"].includes(row.variant) ||
        !PROFILES.includes(row.profile) || !MODES.includes(row.mode) ||
        !REQUIRED_CASES.includes(row.caseId) ||
        numericFields.some(field => typeof row[field] !== "number" || !Number.isFinite(row[field]) || row[field] < 0) ||
        !Number.isInteger(row.readCount) || !Number.isInteger(row.overlappingDuplicateReads) ||
        !Number.isInteger(row.errors) || row.overlappingDuplicateReads > row.readCount ||
        row.firstReadyMs > row.allReadyMs || row.parity !== true || row.errors !== 0) {
      blockers.push("Invalid sample, financial parity failure or browser error");
      return { status: "HOLD" as const, blockers, summaries, duplicateReduction: null };
    }
    if (row.variant === "baseline") baselineDuplicates += row.overlappingDuplicateReads;
    else candidateDuplicates += row.overlappingDuplicateReads;
  }
  for (const profile of PROFILES) for (const mode of MODES) for (const caseId of REQUIRED_CASES) {
    const group = `${profile}/${mode}/${caseId}`;
    const samples = (variant: BrowserSample["variant"]) => evidence.samples.filter(
      row => row.profile === profile && row.mode === mode && row.caseId === caseId && row.variant === variant,
    );
    const baseline = samples("baseline");
    const candidate = samples("candidate");
    if (baseline.length < MIN_RUNS || candidate.length !== baseline.length) {
      blockers.push(group + ": missing or unequal paired runs");
      continue;
    }
    const stats = (rows: BrowserSample[]) => ({
      runs: rows.length,
      firstReadyMedian: percentile(rows.map(r => r.firstReadyMs), .5),
      firstReadyP95: percentile(rows.map(r => r.firstReadyMs), .95),
      allReadyMedian: percentile(rows.map(r => r.allReadyMs), .5),
      allReadyP95: percentile(rows.map(r => r.allReadyMs), .95),
      readCountMedian: percentile(rows.map(r => r.readCount), .5),
      transferredBytesMedian: percentile(rows.map(r => r.transferredBytes), .5),
      longTaskP95: percentile(rows.map(r => r.longTaskMs), .95),
    });
    const b = stats(baseline), c = stats(candidate);
    summaries[group + "/baseline"] = b;
    summaries[group + "/candidate"] = c;
    // Conservative release budget: p95, not just a favourable single run.
    if (caseId === "dashboard" && mode === "cold" && c.firstReadyP95 > 2000)
      blockers.push(group + ": cold first-ready p95 exceeds 2000 ms");
    if (mode === "warm" && c.firstReadyP95 > 300)
      blockers.push(group + ": warm first-ready p95 exceeds 300 ms");
    if (c.firstReadyP95 > b.firstReadyP95 || c.allReadyP95 > b.allReadyP95 ||
        c.longTaskP95 > b.longTaskP95)
      blockers.push(group + ": p95 regression");
  }
  const duplicateReduction = baselineDuplicates > 0 ? 1 - candidateDuplicates / baselineDuplicates : null;
  if (duplicateReduction === null || duplicateReduction < .5)
    blockers.push("At least 50% overlapping duplicate-read reduction not demonstrated");
  return { status: blockers.length ? "HOLD" as const : "BROWSER_PASS" as const, blockers, summaries, duplicateReduction };
}
