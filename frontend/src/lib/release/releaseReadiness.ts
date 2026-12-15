/**
 * P6 release decision (P5 checks plus branch protection and telemetry edge-limit evidence). Accepts reviewed evidence metadata, not raw financial
 * data. A PASS means the supplied evidence inventory meets policy, not that
 * this pure evaluator authenticated an artifact or ran the underlying tests.
 */
export const RELEASE_CHECKS = {
  ci: ["locked-install","typescript","eslint","vitest","production-build","http-smoke"],
  financial: ["income-expense-transfer","wallet-reconciliation","savings-mutations","portfolio-forex-mutations","budget-goal-parity","recurring-retry","backup-restore"],
  security: ["owner-member-viewer","cross-owner-rls","workspace-switch","auth-expiry","ai-consent-revocation","ai-confirmation","production-acl-readonly","main-branch-required-ci","telemetry-edge-limit"],
  performance: ["paired-browser-p95","database-readonly-plans","no-financial-regression"],
  device: ["desktop-browser","iphone-safari","android-browser","dark-mode","keyboard-modal-focus","pwa-reload"],
  deployment: ["exact-deployed-sha","production-readonly-smoke","rollback-target-reviewed"],
} as const;
export type ReleaseDomain = keyof typeof RELEASE_CHECKS;
export type ReleaseEvidence = {
  domain: ReleaseDomain;
  check: string;
  candidateSha: string;
  status: "PASS" | "FAIL" | "NOT_RUN";
  /** Sanitized artifact ID or digest, not credentials or raw ledger data. */
  evidenceId: string;
  reviewed: boolean;
};
export type ReleaseReport = { candidateSha: string; evidence: ReleaseEvidence[] };
const domains = Object.keys(RELEASE_CHECKS) as ReleaseDomain[];
const required = domains.flatMap(domain=>RELEASE_CHECKS[domain].map(check=>({domain,check})));
const SHA = /^[a-f0-9]{40}$/;
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,159}$/;

export function evaluateReleaseReadiness(report: unknown, expectedSha: string) {
  const blockers: string[]=[];
  const statusByDomain: Record<ReleaseDomain,"PASS"|"HOLD"> = {
    ci:"HOLD",financial:"HOLD",security:"HOLD",performance:"HOLD",device:"HOLD",deployment:"HOLD",
  };
  const result=()=>({
    status: blockers.length ? "HOLD" as const : "EVIDENCE_COMPLETE" as const,
    candidateSha: expectedSha, statusByDomain, blockers,
    requiredCount:required.length,
  });
  if(!SHA.test(expectedSha) || !report || typeof report!=="object"){
    blockers.push("Invalid release identity or evidence report");return result();
  }
  const r=report as Partial<ReleaseReport>;
  if(r.candidateSha!==expectedSha || !Array.isArray(r.evidence)){
    blockers.push("Commit identity mismatch or missing evidence list");return result();
  }
  const indexed=new Map<string,ReleaseEvidence>();
  const allowed=new Set(required.map(({domain,check})=>domain+"/"+check));
  const duplicates=new Set<string>();
  for(const row of r.evidence){
    if(!row || typeof row!=="object" || !domains.includes(row.domain) || typeof row.check!=="string"){
      blockers.push("Malformed evidence row");continue;
    }
    const key=row.domain+"/"+row.check;
    if(!allowed.has(key)){blockers.push("Unknown evidence check");continue;}
    if(indexed.has(key)){duplicates.add(key);blockers.push(key+": duplicate evidence");continue;}
    indexed.set(key,row);
  }
  for(const domain of domains){
    let pass=true;
    for(const check of RELEASE_CHECKS[domain]){
      const key=domain+"/"+check;
      const row=indexed.get(key);
      if(!row || duplicates.has(key) || row.candidateSha!==expectedSha || row.status!=="PASS" ||
         row.reviewed!==true || typeof row.evidenceId!=="string" || !ID.test(row.evidenceId)){
        blockers.push(key+": missing, failed, stale, duplicate or unreviewed evidence");
        pass=false;
      }
    }
    if(pass)statusByDomain[domain]="PASS";
  }
  return result();
}
