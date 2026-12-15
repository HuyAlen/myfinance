import { describe, expect, it } from "vitest";
import { BASELINE_SHA, MIN_RUNS, MODES, PROFILES, REQUIRED_CASES, evaluateBrowserEvidence, percentile, type BrowserEvidence, type BrowserSample } from "./releaseGate";

const sha = "1234567890abcdef1234567890abcdef12345678";
function evidence(): BrowserEvidence {
  const samples: BrowserSample[] = [];
  for (const profile of PROFILES) for (const mode of MODES) for (const caseId of REQUIRED_CASES) {
    for (let i=0;i<MIN_RUNS;i++) for (const variant of ["baseline","candidate"] as const) {
      const baseline = variant === "baseline";
      samples.push({ profile, mode, caseId, variant, firstReadyMs: baseline ? 250 : 200,
        allReadyMs: baseline ? 900 : 800, readCount: baseline ? 12 : 6,
        overlappingDuplicateReads: baseline ? 6 : 2, transferredBytes: baseline ? 600 : 400,
        longTaskMs: baseline ? 50 : 40, parity:true, errors:0 });
    }
  }
  return { baselineSha: BASELINE_SHA, candidateSha: sha, fixtureId: "disposable-test", samples };
}
describe("P6 active-route browser release gate", () => {
  it("includes active routes and excludes the retired 3D scene", () => {
    expect(REQUIRED_CASES).toEqual(["dashboard","quick-record","transactions","wallets","savings","investments","forex","debts","goals","budgets","reports","recurring","ai-insights","settings","categories","activity","help"]);
  });
  it("calculates nearest-rank percentiles deterministically", () => {
    expect(percentile([10,2,3,4,5,6,7,8,9,1],.95)).toBe(10);
    expect(percentile([1,2,3,4],.5)).toBe(2);
    expect(() => percentile([], .95)).toThrow();
  });
  it("passes only complete comparable evidence", () => {
    const result = evaluateBrowserEvidence(evidence(),sha);
    expect(result.status).toBe("BROWSER_PASS");
    expect(result.duplicateReduction).toBeCloseTo(2/3);
    expect(Object.keys(result.summaries)).toHaveLength(2 * PROFILES.length * MODES.length * REQUIRED_CASES.length);
  });
  it("holds on missing runs, wrong commit, or omitted fixture", () => {
    const e = evidence();
    e.samples.pop();
    expect(evaluateBrowserEvidence(e,sha).status).toBe("HOLD");
    expect(evaluateBrowserEvidence(evidence(),BASELINE_SHA).status).toBe("HOLD");
    e.fixtureId = "";
    expect(evaluateBrowserEvidence(e,sha).blockers).toContain("Missing fixture identity");
  });
  it("holds on incorrect amounts, errors or nonfinite measurements", () => {
    for (const bad of [{parity:false},{errors:1},{firstReadyMs:NaN},{firstReadyMs:1000,allReadyMs:1}]) {
      const e=evidence(); Object.assign(e.samples[0],bad);
      expect(evaluateBrowserEvidence(e,sha).status).toBe("HOLD");
    }
  });
  it("holds on warm p95 regression and cold dashboard budget failure", () => {
    const e=evidence();
    const warm=e.samples.find(x=>x.variant==="candidate"&&x.mode==="warm")!;
    warm.firstReadyMs=301;
    const cold=e.samples.find(x=>x.variant==="candidate"&&x.mode==="cold"&&x.caseId==="dashboard")!;
    cold.firstReadyMs=2100;cold.allReadyMs=2200;
    const result=evaluateBrowserEvidence(e,sha);
    expect(result.status).toBe("HOLD");
    expect(result.blockers.some(b=>b.includes("warm first-ready"))).toBe(true);
    expect(result.blockers.some(b=>b.includes("cold first-ready"))).toBe(true);
  });
  it("does not mistake a fixture with no duplicate requests for a successful reduction", () => {
    const e=evidence();e.samples.forEach(r=>{r.overlappingDuplicateReads=0;});
    expect(evaluateBrowserEvidence(e,sha).status).toBe("HOLD");
  });
});
