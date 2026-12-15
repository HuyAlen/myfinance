// Node 24, clean exact candidate. Writes only a NOT_RUN inventory to stdout.
// Redirect to a private file outside the repository; never put finance data in it.
import { execFileSync } from "node:child_process";
import { RELEASE_CHECKS } from "../../frontend/src/lib/release/releaseReadiness.ts";
const sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
if(execFileSync("git",["status","--porcelain","--untracked-files=no"],{encoding:"utf8"}).trim())throw new Error("Tracked worktree is dirty");
const evidence=Object.entries(RELEASE_CHECKS).flatMap(([domain,checks])=>
  checks.map(check=>({domain,check,candidateSha:sha,status:"NOT_RUN",reviewed:false,evidenceId:""})));
console.log(JSON.stringify({candidateSha:sha,evidence},null,2));
