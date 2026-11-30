import { describe,expect,it } from "vitest";
import { canEnterImmersiveShell,type ImmersiveShellBlockers } from "./immersiveShellPolicy";
const clear:ImmersiveShellBlockers={authenticated:true,wizardDone:true,tourDone:true,chromeOverlayOpen:false,aiOpen:false,fabSuppressed:false};
describe("P7 shell presentation safety",()=>{
  it("permits only authenticated, unobstructed, onboarded workspaces",()=>expect(canEnterImmersiveShell(clear)).toBe(true));
  it.each(Object.keys(clear) as Array<keyof ImmersiveShellBlockers>)("blocks when %s changes",key=>{
    expect(canEnterImmersiveShell({...clear,[key]:!clear[key]})).toBe(false);
  });
});
