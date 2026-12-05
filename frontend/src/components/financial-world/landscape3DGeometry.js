import * as THREE from "three";
import { filledLandscapeSlots } from "./financialLandscapeVisual";
import { isTwinCityLevel, twinCityBuildings, TWIN_CITY_SITES } from "./financialWorldCity";
import { DAYLIGHT_NOON, getLandscapeDaylightPalette, normalizeDaylightMinute } from "./landscapeDaylight";
import { ROAD } from "./landscapeVehiclePaths";
import { getLandscapeWeatherReaction, makeRainRippleBuffer, rainRippleCount, writeRainRipples } from "./landscapeWeatherReactions";
import { makeAlpinePeak, makeMeadow, terrainNoise } from "./landscape3DDetail";
import { makeLandscapeCitizens } from "./landscape3DCitizens";
import { makeLandscapeRiverCurve, makeLandscapeTransport } from "./landscape3DTransport";
import { makeLandscapeWildlife } from "./landscape3DWildlife";
import { LAKE_SURFACE } from "./landscapeWildlifePaths";

// Coordinates are local world units; no personal finance amounts enter this scene.
export const REGION_POINTS = Object.freeze({
  overview: [-.5, 4.55, -1.6],
  wallets: [-3.4, .36, -.15],
  savings: [-2.7, 1.35, 2.25],
  investments: [3.1, .85, -.65],
  cashflow: [.2, .32, 3.9],
  budgets: [3.15, 1.6, 2.6],
  debts: [-3.3, .8, 3.55],
  goals: [2.8, 2.3, -2.9],
});

function material(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: .87, ...extra });
}

export function makeLandscapeDiorama({ compact = false } = {}) {
  const scene = new THREE.Scene();
  const island = new THREE.Group();
  scene.add(island);
  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  const ownedInstances = new Set();
  const zoneMeshes = [];
  const mats = {
    meadow: material("#ffffff", { vertexColors: true }), alpine: material("#ffffff", { vertexColors: true, flatShading: true }),
    cliffStone: material("#5e6a64", { flatShading: true }), path: material("#d5c3a0"),
    roofDetail: material("#8a4739"), trim: material("#b59066"), windowLight: material("#ffd9a1", { emissive: "#c48835", emissiveIntensity: .17 }),
    flower: material("#b999d2"), shrub: material("#71956b"), cloud: material("#f5f7ee", { transparent: true, opacity: .61, depthWrite: false }),
    grass: material("#83af76"), grassLight: material("#9fc38a"), rock: material("#7a8782", { flatShading: true }),
    darkRock: material("#52696b", { flatShading: true }), snow: material("#eef5f0", { flatShading: true }),
    soil: material("#8a806a"), sand: material("#e1cc9d"), timber: material("#997451"),
    wall: material("#f5e2bf"), roof: material("#b7654d"), glass: material("#79b0be", { roughness: .25 }),
    water: new THREE.MeshPhysicalMaterial({ color: "#258fa9", roughness: .18, metalness: .12, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: 1.25 }), river: new THREE.MeshPhysicalMaterial({ color: "#46a9ba", roughness: .24, metalness: .08, clearcoat: .8, clearcoatRoughness: .15, envMapIntensity: 1.05 }),
    foam: new THREE.MeshBasicMaterial({ color: "#e4fff5", transparent: true, opacity: .7, depthWrite: false }),
    sun: new THREE.MeshBasicMaterial({ color: "#fff0b9" }), gold: material("#e2bb69", { metalness: .12 }),
    flag: material("#f0ad4e", { side: THREE.DoubleSide }),
    activeTree: material("#397d55"), activeTreeLight: material("#72ad70"), neutral: material("#a1b7a4"),
    inactive: material("#c5d3bb"), crop: material("#d6a84e"), warning: new THREE.MeshBasicMaterial({ color: "#e55745" }),
    warningGlow: new THREE.MeshBasicMaterial({ color: "#ffb995", transparent: true, opacity: .32, depthWrite: false }),
    marker: new THREE.MeshBasicMaterial({ color: "#e7ffff", transparent: true, opacity: .95, depthWrite: false }),
  };
  for (const m of Object.values(mats)) ownedMaterials.add(m);
  const unitBox = new THREE.BoxGeometry(1,1,1);
  const cone = new THREE.ConeGeometry(1,1,7);
  const cylinder = new THREE.CylinderGeometry(1,1,1,32);
  const sphere = new THREE.SphereGeometry(1,12,8);
  const torus = new THREE.TorusGeometry(1,.022,6,48);
  const jagged = new THREE.IcosahedronGeometry(1,1);
  for (const g of [unitBox,cone,cylinder,sphere,torus,jagged]) ownedGeometries.add(g);
  const make = (geometry, mat, x,y,z, sx=1,sy=1,sz=1, zone, parent=island) => {
    ownedGeometries.add(geometry);
    const mesh = new THREE.Mesh(geometry,mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(sx,sy,sz);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = !mat.transparent;
    if (zone) { mesh.userData.zone=zone; zoneMeshes.push(mesh); }
    parent.add(mesh);
    return mesh;
  };
  const box = (m,x,y,z,sx,sy,sz,zone,parent) => make(unitBox,m,x,y,z,sx,sy,sz,zone,parent);
  const disc = (m,x,y,z,r,h,rz=1,zone) => make(cylinder,m,x,y,z,r,h,r*rz,zone);
  const ring = (m,x,y,z,r,rz=1) => {
    const mesh=make(torus,m,x,y,z,r,r*rz,1);
    mesh.rotation.x=-Math.PI/2;
    mesh.castShadow=false;mesh.receiveShadow=false;
    return mesh;
  };
  // Floating island: bevelled polygon ground with distinct rock/soil layers.
  const outline=[[-5.2,-3.4],[-3.8,-4.4],[2.5,-4.4],[5.3,-3.1],[5.6,2.9],[3.7,4.6],[-2.5,4.5],[-5.4,3.1]];
  const shape=new THREE.Shape();
  outline.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  const landGeo=new THREE.ExtrudeGeometry(shape,{depth:.62,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.24,bevelThickness:.18});
  const cliff=make(landGeo,mats.darkRock,0,-1.22,0);cliff.rotation.x=-Math.PI/2;
  const soil=make(landGeo,mats.soil,0,-.58,0,1,.98,.52);soil.rotation.x=-Math.PI/2;
  make(makeMeadow(outline,compact),mats.meadow,0,0,0);
  // Cliff facets use deterministic variation, no randomness/historical inference.
  const cliffCount=compact?4:8,cliffGroups=new Map();
  outline.forEach(([x,z],i)=>{
    const next=outline[(i+1)%outline.length];
    for(let j=0;j<cliffCount;j++){
      const t=(j+.5)/cliffCount,n=terrainNoise(i,j,11);
      const px=x+(next[0]-x)*t,pz=z+(next[1]-z)*t;
      // Keep the front river outlet free of rocks.
      if(Math.abs(px-.2)<.65&&pz>4.1)continue;
      const mat=i%3?mats.cliffStone:mats.rock;
      if(!cliffGroups.has(mat))cliffGroups.set(mat,[]);
      cliffGroups.get(mat).push([px,-.74-n*.14,pz,.29+n*.22,.52+n*.34,.32+n*.16,n*.18,j*.6,(n-.5)*.46]);
    }
  });
  // Exactly the original rock transforms and materials, batched per material.
  let cliffInstances=0;
  for(const [mat,positions] of cliffGroups){
    const batch=new THREE.InstancedMesh(jagged,mat,positions.length);ownedInstances.add(batch);
    const dummy=new THREE.Object3D();
    positions.forEach(([x,y,z,sx,sy,sz,rx,ry,rz],i)=>{
      dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(rx,ry,rz);dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);
    });
    batch.name="landscape-static-cliff";batch.userData.decorative=true;batch.raycast=()=>{};
    batch.castShadow=true;batch.receiveShadow=true;batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();island.add(batch);
    cliffInstances+=positions.length;
  }
  // Ridged alpine geometry; height is decorative, never a wealth score.
  let mountainTriangles=0;
  const alpineMeshes=[];
  const peak=(x,z,r,h,seed)=>{
    const geometry=makeAlpinePeak(r,h,seed,compact);
    mountainTriangles+=geometry.index.count/3;
    alpineMeshes.push(make(geometry,mats.alpine,x,.055,z,1,1,1,"overview"));
    alpineMeshes.push(make(jagged,mats.darkRock,x+r*.42,.36,z+r*.28,r*.43,.48,r*.39,"overview"));
  };
  peak(-1.75,-2.05,1.48,3.45,11);peak(.95,-2.45,1.72,3.7,19);peak(-.5,-1.6,2.05,4.6,27);
  // Lazily allocate a fixed, reusable city kit on first simulation only.
  // No second canvas, imported assets, extra frame loop or monthly mesh churn.
  let cityKit=null,cityLevel=null;
  const cityMaterials=new Map();
  const cityMaterial=color=>{
    if(!cityMaterials.has(color)){const m=material(color);ownedMaterials.add(m);cityMaterials.set(color,m);}
    return cityMaterials.get(color);
  };
  const createCityKit=()=>{
    const ground=box(mats.sand,-.25,.13,-2.36,4.12,.18,3.43,"overview");
    const road=box(mats.path,-.25,.235,-2.95,4.02,.035,.18,"overview");
    const road2=box(mats.path,-.25,.235,-1.76,4.02,.035,.15,"overview");
    for(const mesh of [ground,road,road2])mesh.castShadow=false;
    const slots=TWIN_CITY_SITES.map(([x,z])=>{
      const body=box(mats.wall,x,.5,z,.9,.7,.85,"overview");
      const cap=box(mats.roof,x,.95,z,1,.1,.95,"overview");
      const roofLeft=box(mats.roof,x-.22,.95,z,.58,.09,.98,"overview");
      const roofRight=box(mats.roof,x+.22,.95,z,.58,.09,.98,"overview");
      roofLeft.rotation.z=.48;roofRight.rotation.z=-.48;
      const facade=box(mats.glass,x,.6,z+.44,.55,.26,.025,"overview");
      const bands=Array.from({length:3},()=>box(mats.glass,x,1,z+.46,.64,.08,.026,"overview"));
      for(const mesh of [cap,roofLeft,roofRight,facade,...bands])mesh.castShadow=false;
      return {body,cap,roofLeft,roofRight,facade,bands,meshes:[body,cap,roofLeft,roofRight,facade,...bands]};
    });
    return {ground:[ground,road,road2],slots};
  };
  const paintCity=level=>{
    const next=isTwinCityLevel(level)?level:null;
    if(next===cityLevel)return;
    cityLevel=next;
    alpineMeshes.forEach(mesh=>{mesh.visible=next===null;});
    if(next!==null&&!cityKit)cityKit=createCityKit();
    if(!cityKit)return;
    cityKit.ground.forEach(mesh=>{mesh.visible=next!==null;});
    const buildings=next===null?[]:twinCityBuildings(next);
    cityKit.slots.forEach((slot,i)=>{
      const b=buildings[i];
      slot.meshes.forEach(mesh=>{mesh.visible=false;});
      if(!b)return;
      const bottom=.24,top=bottom+b.height;
      slot.body.visible=true;
      slot.body.material=cityMaterial(b.color);
      slot.body.scale.set(b.width,b.height,b.depth);
      slot.body.position.set(b.x,bottom+b.height/2,b.z);
      if(b.kind==="house"){
        slot.roofLeft.visible=slot.roofRight.visible=true;
        slot.roofLeft.position.set(b.x-b.width*.25,top+.1,b.z);
        slot.roofRight.position.set(b.x+b.width*.25,top+.1,b.z);
        slot.roofLeft.scale.set(b.width*.65,.1,b.depth+ .13);
        slot.roofRight.scale.copy(slot.roofLeft.scale);
        slot.facade.visible=true;
        slot.facade.position.set(b.x,bottom+b.height*.55,b.z+b.depth/2+.015);
        slot.facade.scale.set(b.width*.52,.22,.025);
      }else{
        slot.cap.visible=true;
        slot.cap.material=b.kind==="site"?mats.trim:mats.wall;
        slot.cap.position.set(b.x,top+.045,b.z);
        slot.cap.scale.set(b.width+.08,.09,b.depth+.08);
        slot.bands.forEach((band,j)=>{
          band.visible=b.kind==="tower";
          band.position.set(b.x,bottom+b.height*(.23+j*.27),b.z+b.depth/2+.016);
          band.scale.set(b.width*.76,Math.min(.16,b.height*.12),.026);
        });
      }
    });
  };
  // Quiet background foothills, not additional financial gauges.
  make(jagged,mats.grassLight,-3.78,.18,-2.3,1.16,.43,1.0);
  make(jagged,mats.grassLight,3.7,.12,-3.5,1.04,.36,.55);
  // Shallow elliptical lake with a readable vertical share gauge.
  disc(mats.sand,-3.35,.12,-.05,1.52,.22,.74,"wallets");
  const lakeSurface=disc(mats.water,LAKE_SURFACE.x,LAKE_SURFACE.y-.045,LAKE_SURFACE.z,LAKE_SURFACE.rx,.09,.68,"wallets");
  const lakeSurfaceMat=mats.water.clone();ownedMaterials.add(lakeSurfaceMat);lakeSurface.material=lakeSurfaceMat;
  const rippleA=ring(mats.foam,-3.35,.32,-.05,.68,.68);
  const rippleB=ring(mats.foam,-3.35,.325,-.05,.96,.68);
  for(let i=0;i<12;i++){
    const a=i/12*Math.PI*2;
    // Pebbles around the shore, excluding the river connection.
    if(Math.cos(a)>.65&&Math.sin(a)>-.3)continue;
    const r=.09+terrainNoise(i,2,16)*.10;
    make(jagged,mats.rock,-3.35+Math.cos(a)*1.48,.19,-.05+Math.sin(a)*1.07,r,.10,r*.8,"wallets");
  }
  const gaugeBack=box(mats.wall,-4.6,.64,.65,.17,1.05,.2,"wallets");
  const lakeGauge=box(mats.water,-4.6,.18,.77,.12,1,.075,"wallets");
  // River strip: a curved, flat water surface with actual depth-shaded banks.
  const riverCurve=makeLandscapeRiverCurve();
  const ribbon=(width,y)=>{
    const vertices=[],indices=[];
    for(let i=0;i<=44;i++){
      const p=riverCurve.getPoint(i/44),t=riverCurve.getTangent(i/44);
      vertices.push(p.x-t.z*width,y,p.z+t.x*width,p.x+t.z*width,y,p.z-t.x*width);
      if(i<44){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();return geo;
  };
  // Double-sided to keep the strip visible regardless of winding.
  const bankMat=material("#c9d4a0",{side:THREE.DoubleSide});ownedMaterials.add(bankMat);
  mats.river.side=THREE.DoubleSide;
  make(ribbon(.49,.11),bankMat,0,0,0,1,1,1,"cashflow");
  make(ribbon(.39,.145),mats.river,0,0,0,1,1,1,"cashflow");
  // Falling water at the island's front edge, sharing the river's exact status tint.
  const waterfallGeo=new THREE.BufferGeometry();
  waterfallGeo.setAttribute("position",new THREE.Float32BufferAttribute([
    -.19,.145,4.42, .59,.145,4.42, -.13,-.28,4.63, .53,-.28,4.63,
    -.09,-.98,4.72, .49,-.98,4.72, -.04,-1.62,4.82, .44,-1.62,4.82,
  ],3));
  waterfallGeo.setIndex([0,2,1,1,2,3,2,4,3,3,4,5,4,6,5,5,6,7]);waterfallGeo.computeVertexNormals();
  const cascade=make(waterfallGeo,mats.river,0,0,0,1,1,1,"cashflow");cascade.castShadow=false;
  const waterfallFoam=Array.from({length:5},(_,i)=>{
    const f=box(mats.foam,-.10+i*.14,0,4.65,.025,.32,.035);f.castShadow=false;f.receiveShadow=false;return f;
  });
  const glints=Array.from({length:9},(_,i)=>{
    const glint=box(mats.foam,0,.19,0,.045,.012,.24);
    glint.castShadow=false;glint.receiveShadow=false;
    glint.name="landscape-flow-glint";glint.userData.phase=i/9;
    return glint;
  });
  // Ten fixed tree and plot slots. Tint is the only quantity encoding.
  const trees=[];
  for(let i=0;i<10;i++){
    const x=-4.55+(i%5)*.78+(i>=5?.13:0),z=1.45+Math.floor(i/5)*.95+((i%2)*.12);
    const group=new THREE.Group();group.position.set(x,.1,z);island.add(group);
    const height=.86+terrainNoise(i,3,8)*.32;
    group.scale.set(.93+height*.08,height,.93+height*.08);
    box(mats.timber,0,.20,0,.105,.40,.105,"savings",group);
    const crowns=[
      make(cone,mats.neutral,0,.52,0,.39,.60,.39,"savings",group),
      make(cone,mats.neutral,0,.73,0,.34,.56,.34,"savings",group),
      make(cone,mats.neutral,0,.93,0,.28,.53,.28,"savings",group),
      make(cone,mats.neutral,0,1.13,0,.19,.48,.19,"savings",group),
    ];
    crowns.forEach((c,j)=>{c.rotation.y=(i+j)*.23;});
    trees.push({group,crowns});
  }
  const plots=[];
  box(mats.soil,3.25,.14,-.75,3.5,.26,2.65,"investments");
  box(mats.grassLight,3.25,.32,-.75,3.42,.1,2.55,"investments");
  for(let i=0;i<10;i++){
    const x=2.02+(i%5)*.62,z=-1.34+Math.floor(i/5)*1.05;
    box(mats.timber,x,.41,z,.52,.12,.83,"investments");
    const crop=box(mats.neutral,x,.53,z,.43,.15,.7,"investments");
    plots.push(crop);
  }
  // Raised garden beds and fine slats, without adding countable investment slots.
  for(let i=0;i<10;i++){
    const x=2.02+(i%5)*.62,z=-1.34+Math.floor(i/5)*1.05;
    box(mats.trim,x-.255,.48,z,.045,.15,.86,"investments");
    box(mats.trim,x+.255,.48,z,.045,.15,.86,"investments");
  }
  // Bridge, house with separate pitched roof, windows, and goal podium.
  for(let i=0;i<7;i++) box(mats.timber,-3.3+(i-3)*.19,.44,3.55,.17,.12,.78,"debts");
  for(const z of [3.14,3.96]) {
    box(mats.timber,-3.3,.77,z,1.55,.09,.07,"debts");
    for(const x of [-3.97,-3.3,-2.63])box(mats.timber,x,.58,z,.075,.48,.075,"debts");
  }
  box(mats.sand,3.15,.14,2.6,2.65,.25,2.35,"budgets");
  box(mats.wall,3.15,.72,2.6,1.45,1.1,1.35,"budgets");
  for(const sign of [-1,1]){
    const roof=box(mats.roof,3.15+sign*.39,1.42,2.6,.96,.13,1.62,"budgets");
    roof.rotation.z=-sign*.48;
  }
  box(mats.timber,3.1,.44,3.285,.29,.62,.05,"budgets");
  box(mats.glass,3.57,.82,3.29,.35,.33,.055,"budgets");
  box(mats.glass,3.89,.82,2.38,.055,.34,.38,"budgets");
  // Tiled roof, chimney, luminous windows and porch path.
  for(const sign of [-1,1]){
    for(let i=0;i<(compact?5:9);i++){
      const z=1.86+i*(1.48/((compact?5:9)-1));
      const ridge=box(mats.roofDetail,3.15+sign*.39,1.495,z,.92,.035,.035,"budgets");
      ridge.rotation.z=-sign*.48;
    }
  }
  box(mats.roofDetail,3.48,1.74,2.25,.19,.47,.22,"budgets");
  box(mats.trim,3.48,1.99,2.25,.25,.065,.28,"budgets");
  box(mats.windowLight,3.57,.82,3.326,.275,.25,.018,"budgets");
  box(mats.trim,3.57,.82,3.343,.035,.31,.025,"budgets");
  box(mats.trim,3.57,.82,3.343,.31,.035,.025,"budgets");
  box(mats.windowLight,3.928,.82,2.38,.02,.26,.3,"budgets");
  for(let i=0;i<5;i++)box(mats.path,2.8-i*.27,.075,3.8-i*.08,.24,.08,.24,"budgets");
  const beacon=make(sphere,mats.warning,3.95,1.88,2.65,.16,.16,.16,"budgets");
  const glow=make(sphere,mats.warningGlow,3.95,1.88,2.65,.26,.26,.26);
  disc(mats.rock,2.8,.34,-2.9,.83,.65,1,"goals");
  disc(mats.sand,2.8,.73,-2.9,.91,.18,1,"goals");
  box(mats.timber,2.8,1.61,-2.9,.06,1.65,.06,"goals");
  const flagGeo=new THREE.BufferGeometry();
  flagGeo.setAttribute("position",new THREE.Float32BufferAttribute([0,0,0,.78,-.17,0,0,-.39,0],3));flagGeo.computeVertexNormals();
  const flag=make(flagGeo,mats.flag,2.83,2.39,-2.9,1,1,1,"goals");
  box(mats.wall,2.8,.92,-2.02,1.05,.095,.085,"goals");
  const goalBar=box(mats.activeTreeLight,2.8,.93,-1.96,1,.075,.04,"goals");
  // Decorative groundcover is instanced and fixed across all finance states.
  let detailInstances=0;
  const instanceBatch=(m,positions)=>{
    const batch=new THREE.InstancedMesh(jagged,m,positions.length);ownedInstances.add(batch);
    batch.name="landscape-static-detail";batch.userData.decorative=true;batch.raycast=()=>{};
    const dummy=new THREE.Object3D();
    positions.forEach(([x,y,z,sx,sy,sz,a],i)=>{
      dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(0,a,0);dummy.updateMatrix();
      batch.setMatrixAt(i,dummy.matrix);
    });
    batch.instanceMatrix.needsUpdate=true;batch.receiveShadow=true;batch.castShadow=false;batch.computeBoundingSphere();island.add(batch);
    detailInstances+=positions.length;return batch;
  };
  const gardenEdge=[],flowers=[],boulders=[];
  // Deliberately use small shrubs rather than extra trees in the share gauge.
  for(let i=0;i<(compact?16:42);i++){
    const n=terrainNoise(i,3,12),m=terrainNoise(i,5,18);
    const x=i%2===0?4.7+n*.34:-4.75-n*.12,z=-2.8+m*5.6;
    const r=.10+n*.12;
    gardenEdge.push([x,.09+r*.38,z,r,r*.63,r,n*6]);
    if(i%3===0)flowers.push([x+.12,.16,z+.13,.055,.07,.055,m*6]);
    if(i%4===0)boulders.push([x*.91,.09,z,.18,.14,.13,n*6]);
  }
  instanceBatch(mats.shrub,gardenEdge);instanceBatch(mats.flower,flowers);instanceBatch(mats.rock,boulders);
  // Shaded receiver beneath the floating island, not a solid opaque floor.
  const shadowMat=new THREE.ShadowMaterial({color:"#293d3f",opacity:.23});ownedMaterials.add(shadowMat);
  const shadow=make(new THREE.PlaneGeometry(28,20),shadowMat,0,-1.84,0);
  shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;shadow.receiveShadow=true;
  // Fixed cloud geometry; P5 changes only material/sky lighting by weather.
  const clouds=[];
  const cloudPositions=[[-6.5,4.0,-6.4],[5.2,4.1,-7.0],[-7.2,1.2,-3.7]];
  for(const [i,[x,y,z]] of cloudPositions.entries()){
    const group=new THREE.Group();group.position.set(x,y,z);island.add(group);
    for(let j=0;j<(compact?3:5);j++){
      const c=make(sphere,mats.cloud,(j-2)*.48,Math.sin(j*1.8)*.12,Math.cos(j)*.13,.8,.29+.09*(j%3),.48,undefined,group);
      c.castShadow=false;c.receiveShadow=false;
    }
    clouds.push({group,x,phase:i*2});
  }
  // Bounded weather atmosphere, independent of asset values and budgets.
  const selectedMarker=ring(mats.marker,0,0,0,.27);
  selectedMarker.rotation.x=-Math.PI/2;
  const haloMat=new THREE.MeshBasicMaterial({color:"#a4f2ff",transparent:true,opacity:.5,depthWrite:false});ownedMaterials.add(haloMat);
  const markerHalo=ring(haloMat,0,0,0,.36);
  const hemisphere=new THREE.HemisphereLight("#d9edff","#6f7860",1.35);scene.add(hemisphere);
  const key=new THREE.DirectionalLight("#ffe4ae",3.1);
  key.position.set(6.8,10,3.2);key.castShadow=true;
  key.shadow.camera.left=-8;key.shadow.camera.right=8;key.shadow.camera.top=8;key.shadow.camera.bottom=-8;
  key.shadow.camera.near=.5;key.shadow.camera.far=28;key.shadow.normalBias=.035;key.shadow.bias=-.00025;
  scene.add(key);scene.add(key.target);
  const fill=new THREE.DirectionalLight("#b0d8f1",1.1);fill.position.set(-6,5,-5);scene.add(fill);
  // Single non-interactive line batch, with fixed density by device class.
  // Positions are deterministic and do not encode the size of a loss.
  const rainCount=compact?48:96;
  const rainSeeds=Array.from({length:rainCount},(_,i)=>[
    (terrainNoise(i,2,51)-.5)*10.6,
    (terrainNoise(i,3,52)-.5)*8.2,
    terrainNoise(i,4,53),
  ]);
  const rainPositions=new Float32Array(rainCount*6);
  const rainGeo=new THREE.BufferGeometry();
  const rainAttribute=new THREE.BufferAttribute(rainPositions,3);
  rainAttribute.setUsage(THREE.DynamicDrawUsage);
  rainGeo.setAttribute("position",rainAttribute);
  const rainMaterial=new THREE.LineBasicMaterial({color:"#d9efff",transparent:true,opacity:.52,depthWrite:false});
  const rain=new THREE.LineSegments(rainGeo,rainMaterial);
  rain.visible=false;rain.frustumCulled=false;rain.renderOrder=2;
  island.add(rain);ownedGeometries.add(rainGeo);ownedMaterials.add(rainMaterial);
  // Reuse one line buffer for all lake splash rings; no per-drop meshes.
  const splashPositions=makeRainRippleBuffer(compact),splashGeo=new THREE.BufferGeometry();
  const splashAttribute=new THREE.BufferAttribute(splashPositions,3);splashAttribute.setUsage(THREE.DynamicDrawUsage);
  splashGeo.setAttribute("position",splashAttribute);ownedGeometries.add(splashGeo);
  const splashMaterial=new THREE.LineBasicMaterial({color:"#d9f6ff",transparent:true,opacity:.56,depthWrite:false});ownedMaterials.add(splashMaterial);
  const splashes=new THREE.LineSegments(splashGeo,splashMaterial);
  splashes.name="landscape-weather-splashes";splashes.userData.decorative=true;splashes.raycast=()=>{};
  splashes.visible=false;splashes.frustumCulled=false;splashes.renderOrder=3;island.add(splashes);
  // Two small road lamps on the median; no extra light/shadow passes.
  const streetLampCount=compact?1:2;
  for(const x of [ROAD.left+.42,ROAD.right-.42].slice(0,streetLampCount)){
    const pole=box(mats.trim,x,.215,ROAD.z,.027,.31,.027);
    const lamp=box(mats.windowLight,x,.387,ROAD.z,.079,.07,.079);
    pole.castShadow=false;lamp.castShadow=false;lamp.receiveShadow=false;
    pole.userData.decorative=lamp.userData.decorative=true;
  }
  // Decorative citizens are deliberately absent from zoneMeshes and update().
  // Instance buffers require their own dispose, independent of shared geometry.
  let baseDisposed=false;
  const disposeBase=()=>{
    if(baseDisposed)return;baseDisposed=true;
    const release=fn=>{try{fn();}catch{/* continue independent releases */}};
    release(()=>key.shadow.dispose());
    ownedInstances.forEach(batch=>{release(()=>batch.removeFromParent());release(()=>batch.dispose());});
    ownedGeometries.forEach(g=>release(()=>g.dispose()));ownedMaterials.forEach(m=>release(()=>m.dispose()));
    ownedInstances.clear();ownedGeometries.clear();ownedMaterials.clear();
    scene.clear();
  };
  let citizens,transport,wildlife;
  try{citizens=makeLandscapeCitizens(island,{compact});}
  catch(error){disposeBase();throw error;}
  try{transport=makeLandscapeTransport(island,riverCurve,{compact});}
  catch(error){citizens.dispose();disposeBase();throw error;}
  try{wildlife=makeLandscapeWildlife(island,{compact});}
  catch(error){transport.dispose();citizens.dispose();disposeBase();throw error;}
  let weather="neutral",flow="neutral",daylightMinute=DAYLIGHT_NOON;
  let lighting=getLandscapeDaylightPalette(weather,daylightMinute);
  let reaction=getLandscapeWeatherReaction(weather),weatherEconomy=false,weatherSeconds=0,weatherAmbient=false;
  const paintWeatherMotion=(seconds,ambient)=>{
    const moving=ambient&&!weatherEconomy;
    const t=Number.isFinite(seconds)?Math.max(0,seconds):0;
    const wind=reaction.wind,windTime=t*reaction.windRate;
    clouds.forEach(({group,x,phase})=>{group.position.x=x+(moving?Math.sin(windTime*.12+phase)*.44*wind:0);});
    trees.forEach(({group},i)=>{group.rotation.z=moving?Math.sin(windTime*1.1+i)*.018*wind:0;});
    flag.rotation.y=moving?Math.sin(windTime*2.5)*.16*wind:0;
    if(splashes.visible){writeRainRipples(splashPositions,t,moving,true);splashAttribute.needsUpdate=true;}
  };
  const setWeatherReactionTier=tier=>{
    const next=tier==="economy";if(next===weatherEconomy)return;
    weatherEconomy=next;paintWeatherMotion(weatherSeconds,weatherAmbient);
  };
  const animateRain=(seconds,ambient)=>{
    if(!rain.visible)return;
    const offset=ambient&&Number.isFinite(seconds)?Math.max(0,seconds)*.41:0;
    for(let i=0;i<rainCount;i++){
      const [x,z,phase]=rainSeeds[i],y=5.8-((phase+offset)%1)*5.5,idx=i*6;
      rainPositions[idx]=x;rainPositions[idx+1]=y;rainPositions[idx+2]=z;
      rainPositions[idx+3]=x-.055*reaction.wind;rainPositions[idx+4]=y-.26;rainPositions[idx+5]=z+.025*reaction.wind;
    }
    rainAttribute.needsUpdate=true;
  };
  let appliedWeather=null,appliedMinute=-1;
  const setWeather=(next)=>{
    if(appliedWeather===next&&appliedMinute===daylightMinute)return;
    appliedWeather=next;appliedMinute=daylightMinute;
    // Apply privacy/off/loading changes immediately, never blend old signals.
    const palette=getLandscapeDaylightPalette(next,daylightMinute);
    lighting=palette;weather=next;reaction=getLandscapeWeatherReaction(next);
    hemisphere.color.set(palette.hemisphereColor);hemisphere.intensity=palette.hemisphereIntensity;
    key.color.set(palette.keyColor);key.intensity=palette.keyIntensity;
    fill.color.set(palette.fillColor);fill.intensity=palette.fillIntensity;
    mats.cloud.color.set(palette.cloudColor);mats.cloud.opacity=palette.cloudOpacity;
    scene.environmentIntensity=palette.environmentIntensity;
    mats.windowLight.emissiveIntensity=palette.windowIntensity;
    transport.setNightlight(palette.lampStrength);
    citizens.setRainGear(reaction.wet);transport.setWetRoad(reaction.wet);wildlife.setFlightMotion(reaction.flightMotion);
    // Surface reflectivity only; preserve financial gauge and river colors.
    lakeSurfaceMat.envMapIntensity=1.25*reaction.waterReflection;
    lakeSurfaceMat.roughness=reaction.wet?.27:.18;
    mats.river.envMapIntensity=1.05*reaction.waterReflection;
    mats.river.roughness=reaction.wet?.32:.24;
    const hadSplashes=splashes.visible;splashes.visible=reaction.wet;
    if(!splashes.visible&&hadSplashes){writeRainRipples(splashPositions,0,false,false);splashAttribute.needsUpdate=true;}
    paintWeatherMotion(weatherSeconds,weatherAmbient);
    const wasRaining=rain.visible;rain.visible=palette.rain;
    if(rain.visible&&!wasRaining)animateRain(0,false);
    if(!rain.visible&&wasRaining){rainPositions.fill(0);rainAttribute.needsUpdate=true;}
  };
  const setDaylight=minute=>{
    const normalized=normalizeDaylightMinute(minute);
    if(normalized===daylightMinute)return false;
    daylightMinute=normalized;setWeather(weather);return true;
  };
  const flowPoint=new THREE.Vector3(),flowTangent=new THREE.Vector3();
  const paintFlow=(seconds,ambient)=>{
    if(flow==="neutral")return;
    glints.forEach(mesh=>{
      const t=(mesh.userData.phase+(ambient?seconds*.16:0))%1;
      riverCurve.getPoint(t,flowPoint);riverCurve.getTangent(t,flowTangent);
      mesh.position.set(flowPoint.x,.19,flowPoint.z);mesh.rotation.y=Math.atan2(flowTangent.x,flowTangent.z);
    });
    waterfallFoam.forEach((mesh,i)=>{
      const t=(i*.2+(ambient?seconds*.53:0))%1;
      mesh.position.y=.07-t*1.58;mesh.position.z=4.49+t*.34;
    });
  };
  const update=(visual,selected,nextWeather="neutral")=>{
    setWeather(nextWeather);
    paintCity(visual.cityLevel);
    const forest=filledLandscapeSlots(visual.savingShare),garden=filledLandscapeSlots(visual.investmentShare);
    trees.forEach(({crowns},i)=>crowns.forEach((mesh,j)=>{mesh.material=forest===null?mats.neutral:i<forest?(j>=2?mats.activeTreeLight:mats.activeTree):mats.inactive;}));
    plots.forEach((mesh,i)=>{mesh.material=garden===null?mats.neutral:i<garden?mats.crop:mats.inactive;});
    lakeGauge.visible=visual.liquidShare!==null&&visual.liquidShare>0;
    gaugeBack.material=visual.liquidShare===null?mats.neutral:mats.wall;
    if(visual.liquidShare!==null){lakeGauge.scale.y=Math.max(.001,visual.liquidShare);lakeGauge.position.y=.12+visual.liquidShare*.5;}
    goalBar.visible=visual.goalProgress!==null&&visual.goalProgress>0;
    if(visual.goalProgress!==null){goalBar.scale.x=Math.max(.001,visual.goalProgress);goalBar.position.x=2.3+visual.goalProgress*.5;}
    beacon.visible=glow.visible=visual.budgetWarning;
    const previousFlow=flow;flow=visual.flow;
    mats.river.color.set(flow==="negative"?"#bc8166":flow==="positive"?"#46adba":"#8faebc");
    glints.forEach(mesh=>{mesh.visible=flow!=="neutral";});
    waterfallFoam.forEach(mesh=>{mesh.visible=flow!=="neutral";});
    if(previousFlow!==flow)paintFlow(weatherSeconds,weatherAmbient&&!weatherEconomy);
    const point=REGION_POINTS[selected]??REGION_POINTS.overview;
    selectedMarker.position.set(point[0],point[1]+.08,point[2]);
    markerHalo.position.copy(selectedMarker.position);
  };
  const animate=(seconds,ambient)=>{
    citizens.animate(seconds,ambient);
    transport.animate(seconds,ambient);
    wildlife.animate(seconds,ambient);
    weatherSeconds=Number.isFinite(seconds)?Math.max(0,seconds):0;weatherAmbient=Boolean(ambient);
    paintWeatherMotion(weatherSeconds,weatherAmbient);
    animateRain(seconds,ambient);
    paintFlow(weatherSeconds,weatherAmbient&&!weatherEconomy);
    const wave=ambient?Math.sin(seconds*1.8):0;
    const markerSize=.36+(ambient?(wave+1)*.075:0);
    markerHalo.scale.set(markerSize,markerSize,1);
    haloMat.opacity=ambient?.32+(wave+1)*.14:.48;
    rippleA.scale.set(.68+wave*.10,(.68+wave*.10)*.68,1);
    rippleB.scale.set(.96+wave*.065,(.96+wave*.065)*.68,1);
    if(glow.visible)glow.scale.setScalar(.27+(ambient?(Math.sin(seconds*2)+1)*.035:0));
  };
  const snapshot=()=>({
    cityLevel,cityBuildingCount:cityKit?.slots.filter(s=>s.body.visible).length??0,
    cityBuildingHeights:cityKit?.slots.filter(s=>s.body.visible).map(s=>s.body.scale.y)??[],
    visibleAlpineMeshes:alpineMeshes.filter(m=>m.visible).length,
    mountainTriangles,detailInstances,cliffInstances,cliffBatches:cliffGroups.size,citizens:citizens.snapshot(),transport:transport.snapshot(),wildlife:wildlife.snapshot(),
    weatherReaction:{wind:reaction.wind,windRate:reaction.windRate,wet:reaction.wet,flightMotion:reaction.flightMotion,economy:weatherEconomy,
      splashCount:rainRippleCount(compact),splashesVisible:splashes.visible,splashes:Array.from(splashPositions),
      umbrellas:citizens.rainGearSnapshot(),road:transport.roadReactionSnapshot(),
      lakeReflection:lakeSurfaceMat.envMapIntensity,lakeRoughness:lakeSurfaceMat.roughness,gaugeReflection:mats.water.envMapIntensity,
      riverReflection:mats.river.envMapIntensity,riverColor:mats.river.color.getHexString(),
      cloudOffsets:clouds.map(({group,x})=>group.position.x-x),treeAngles:trees.map(({group})=>group.rotation.z),flagAngle:flag.rotation.y},
    daylight:{minute:daylightMinute,phase:lighting.phase,night:lighting.night,windowIntensity:mats.windowLight.emissiveIntensity,streetLampCount,hemisphereIntensity:hemisphere.intensity,fillIntensity:fill.intensity},
    weather,rainCount,rainVisible:rain.visible,rainY:rain.visible?rainPositions[1]:null,
    keyIntensity:key.intensity,cloudOpacity:mats.cloud.opacity,environmentIntensity:scene.environmentIntensity,
    meshCount: (()=>{let count=0;scene.traverse(obj=>{if(obj.isMesh)count++;});return count;})(),
    treeSlots:trees.length,investmentSlots:plots.length,
    coloredTrees:trees.filter(t=>t.crowns[0].material===mats.activeTree).length,
    coloredPlots:plots.filter(p=>p.material===mats.crop).length,
    liquidVisible:lakeGauge.visible,goalVisible:goalBar.visible,warningVisible:beacon.visible,
    visibleRegions:[...new Set(zoneMeshes.map(m=>m.userData.zone))].sort(),
    flow,
  });
  const dispose=()=>{
    wildlife.dispose();
    transport.dispose();
    citizens.dispose();
    disposeBase();
  };
  return {scene,key,zoneMeshes,update,animate,snapshot,dispose,setDaylight,setWeatherReactionTier,setCitizenTier:citizens.setTier,setCitizensEnabled:citizens.setEnabled,setTransportTier:transport.setTier,setTransportEnabled:transport.setEnabled,setWildlifeTier:wildlife.setTier,setWildlifeEnabled:wildlife.setEnabled};
}
