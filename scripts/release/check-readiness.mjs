// Node 24; run from candidate repository root. No network, deployment or writes.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { evaluateReleaseReadiness } from "../../frontend/src/lib/release/releaseReadiness.ts";
const [file,...rest]=process.argv.slice(2);
if(!file||rest.length)throw new Error("Usage: node scripts/release/check-readiness.mjs <reviewed-evidence.json>");
const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
if(execFileSync("git",["status","--porcelain","--untracked-files=no"],{encoding:"utf8"}).trim())throw new Error("Tracked worktree is dirty");
const report=JSON.parse(readFileSync(file,"utf8"));
const result=evaluateReleaseReadiness(report,sha);
console.log(JSON.stringify(result,null,2));
if(result.status!=="EVIDENCE_COMPLETE")process.exitCode=1;
// EVIDENCE_COMPLETE is inventory validation only; an operator must verify the
// referenced artifacts, their provenance, and the actual deployment target.
