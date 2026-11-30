import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import { FinancialLandscapeView } from "./FinancialWorldPage";
const read=(name:string)=>readFileSync(path.resolve(__dirname,name),"utf8");
const page=read("FinancialWorldPage.tsx"),css=read("FinancialLandscape.module.css"),engine=read("landscape3DEngine.js"),geometry=read("landscape3DGeometry.js"),detail=read("landscape3DDetail.js");
const noop=()=>{};
describe("P4.1 premium graphics contracts",()=>{
  it("retains SSR fallback and native labels with an icon per region",()=>{
    const html=renderToStaticMarkup(createElement(FinancialLandscapeView,{state:{kind:"loading"},selected:"overview",period:"tháng 11",hidden:false,onSelect:noop,onToggle:noop,onRefresh:noop,motionEnabled:true,onToggleMotion:noop}));
    expect(html).toContain('data-landscape-quality="p4.1"');
    expect(html).toContain('data-landscape-renderer="svg"');
    expect(html.match(/data-financial-world-zone="/g)).toHaveLength(8);
    expect(html).not.toMatch(/<canvas|<script|<image/);
    expect(page).toContain("RegionIcon size={14}");
    expect(Buffer.byteLength(html,"utf8")).toBeLessThan(64*1024);
  });
  it("uses local procedural relief, physical water and sky reflections with cleanup",()=>{
    expect(geometry).toContain("makeAlpinePeak");
    expect(geometry).toContain("new THREE.MeshPhysicalMaterial");
    expect(geometry).toContain("waterfallGeo");
    expect(geometry).toContain("new THREE.InstancedMesh");
    expect(detail).toContain("THREE.DataTexture");
    expect(engine).toContain("world.scene.environment=environment");
    expect(engine).toContain("environment.dispose()");
    expect(engine).toContain("makeLandscapeDiorama({compact})");
    expect(detail+geometry).not.toMatch(/TextureLoader|GLTFLoader|https?:\/\//);
  });
  it("moves camera controls into the scene on desktop, while retaining mobile scroll and accessible labels",()=>{
    expect(css).toContain("width: min(100%, 1320px");
    expect(css).toContain('.stage[data-landscape-renderer="webgl"] .cameraDock');
    expect(css).toContain("min-width: 44px; min-height: 44px");
    expect(css).toContain("touch-action: pan-y");
    expect(css).not.toMatch(/backdrop-filter|will-change/);
    expect(page).toContain('className={styles.cameraDock}');
    expect(page.indexOf('data-landscape-camera-controls="true"')).toBeLessThan(page.indexOf('Thiết bị chưa hỗ trợ 3D'));
  });
});
