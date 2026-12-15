import { describe, expect, it } from "vitest";
import { evaluateReleaseReadiness, RELEASE_CHECKS, type ReleaseDomain, type ReleaseReport } from "./releaseReadiness";
const sha="1234567890abcdef1234567890abcdef12345678";
function complete():ReleaseReport{
  return {candidateSha:sha,evidence:(Object.keys(RELEASE_CHECKS) as ReleaseDomain[]).flatMap(domain=>
    RELEASE_CHECKS[domain].map(check=>({domain,check,candidateSha:sha,status:"PASS" as const,evidenceId:domain+":"+check,reviewed:true})))};
}
describe("P6 fail-closed release evidence inventory",()=>{
  it("preserves P5 checks and requires branch protection and telemetry edge-limit evidence",()=>{
    const report=complete();
    expect(evaluateReleaseReadiness(report,sha).requiredCount).toBe(34);
    report.evidence=report.evidence.filter(r=>r.check!=="main-branch-required-ci" && r.check!=="telemetry-edge-limit");
    const result=evaluateReleaseReadiness(report,sha);
    expect(result.status).toBe("HOLD");
    expect(result.statusByDomain.security).toBe("HOLD");
  });
  it("requires every independently reviewed exact-commit gate",()=>{
    const result=evaluateReleaseReadiness(complete(),sha);
    expect(result.status).toBe("EVIDENCE_COMPLETE");
    expect(result.blockers).toEqual([]);
    expect(Object.values(result.statusByDomain)).toEqual(Array(6).fill("PASS"));
  });
  it("never equates full CI with release readiness",()=>{
    const report=complete();
    report.evidence=report.evidence.filter(r=>r.domain==="ci");
    const result=evaluateReleaseReadiness(report,sha);
    expect(result.status).toBe("HOLD");
    expect(result.statusByDomain.ci).toBe("PASS");
    expect(result.statusByDomain.security).toBe("HOLD");
    expect(result.statusByDomain.deployment).toBe("HOLD");
  });
  it.each(["FAIL","NOT_RUN"] as const)("holds on %s",status=>{
    const report=complete();report.evidence[0].status=status;
    expect(evaluateReleaseReadiness(report,sha).status).toBe("HOLD");
  });
  it("holds on stale, missing, duplicate or unreviewed evidence",()=>{
    for(const change of [
      (r:ReleaseReport)=>{r.evidence[0].candidateSha="f".repeat(40);},
      (r:ReleaseReport)=>{r.evidence.pop();},
      (r:ReleaseReport)=>{r.evidence.push({...r.evidence[0]});},
      (r:ReleaseReport)=>{r.evidence[0].reviewed=false;},
      (r:ReleaseReport)=>{r.evidence[0].evidenceId="";},
    ]){
      const report=complete();change(report);
      expect(evaluateReleaseReadiness(report,sha).status).toBe("HOLD");
    }
  });
  it("rejects invalid JSON shape and wrong release SHA",()=>{
    for(const report of [null,{}, {candidateSha:sha,evidence:[null]},complete()]){
      expect(evaluateReleaseReadiness(report,"f".repeat(40)).status).toBe("HOLD");
    }
    expect(evaluateReleaseReadiness(null,sha).status).toBe("HOLD");
    expect(evaluateReleaseReadiness({candidateSha:sha,evidence:[null]},sha).status).toBe("HOLD");
  });
});
