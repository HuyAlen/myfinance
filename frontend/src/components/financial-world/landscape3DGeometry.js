import * as THREE from "three";
import { filledLandscapeSlots } from "./financialLandscapeVisual";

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

export function makeLandscapeDiorama() {
  const scene = new THREE.Scene();
  const island = new THREE.Group();
  scene.add(island);
  const ownedGeometries = new Set();
  const ownedMaterials = new Set();
  const zoneMeshes = [];
  const mats = {
    grass: material("#83af76"), grassLight: material("#9fc38a"), rock: material("#7a8782", { flatShading: true }),
    darkRock: material("#52696b", { flatShading: true }), snow: material("#eef5f0", { flatShading: true }),
    soil: material("#8a806a"), sand: material("#e1cc9d"), timber: material("#997451"),
    wall: material("#f5e2bf"), roof: material("#b7654d"), glass: material("#79b0be", { roughness: .25 }),
    water: material("#56afbd", { roughness: .23, metalness: .16 }), river: material("#60b7ba", { roughness: .26, metalness: .12 }),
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
  for (const g of [unitBox,cone,cylinder,sphere,torus]) ownedGeometries.add(g);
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
  const topGeo=new THREE.ShapeGeometry(shape);
  const ground=make(topGeo,mats.grass,0,.035,0);ground.rotation.x=-Math.PI/2;
  // Cliff facets use deterministic variation, no randomness/historical inference.
  outline.forEach(([x,z],i)=>{
    const next=outline[(i+1)%outline.length];
    for(let j=1;j<=3;j++){
      const t=j/4;
      const rock=make(sphere,i%2?mats.rock:mats.darkRock,x+(next[0]-x)*t,-.8,z+(next[1]-z)*t,.32,.57+(j%2)*.18,.29);
      rock.rotation.z=(j-2)*.22;
    }
  });
  // Faceted mountains and separate snow caps (not scaled by net worth).
  const peak=(x,z,r,h)=>{
    const body=make(new THREE.ConeGeometry(r,h,7),mats.rock,x,h/2+.05,z,1,1,1,"overview");
    body.rotation.y=.23;
    const cap=make(new THREE.ConeGeometry(r*.39,h*.39,7),mats.snow,x,h*.805+.065,z,1,1,1,"overview");
    cap.rotation.y=.23;
    make(sphere,mats.darkRock,x+r*.45,.5,z+r*.25,r*.5,.55,r*.43,"overview");
  };
  peak(-1.75,-2.05,1.48,3.45);peak(.95,-2.45,1.72,3.7);peak(-.5,-1.6,2.05,4.6);
  // Shallow elliptical lake with a readable vertical share gauge.
  disc(mats.sand,-3.35,.12,-.05,1.52,.22,.74,"wallets");
  disc(mats.water,-3.35,.26,-.05,1.39,.09,.68,"wallets");
  const rippleA=ring(mats.foam,-3.35,.32,-.05,.68,.68);
  const rippleB=ring(mats.foam,-3.35,.325,-.05,.96,.68);
  const gaugeBack=box(mats.wall,-4.6,.64,.65,.17,1.05,.2,"wallets");
  const lakeGauge=box(mats.water,-4.6,.18,.77,.12,1,.075,"wallets");
  // River strip: a curved, flat water surface with actual depth-shaded banks.
  const riverCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.3,.12,.12),new THREE.Vector3(-1.3,.12,.55),
    new THREE.Vector3(-.45,.12,1.55),new THREE.Vector3(.65,.12,2.4),
    new THREE.Vector3(.2,.12,3.5),new THREE.Vector3(.2,.12,4.45),
  ]);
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
  const glints=Array.from({length:9},(_,i)=>{
    const glint=box(mats.foam,0,.19,0,.045,.012,.24);
    glint.castShadow=false;glint.receiveShadow=false;
    glint.userData.phase=i/9;
    return glint;
  });
  // Ten fixed tree and plot slots. Tint is the only quantity encoding.
  const trees=[];
  for(let i=0;i<10;i++){
    const x=-4.55+(i%5)*.78+(i>=5?.13:0),z=1.45+Math.floor(i/5)*.95+((i%2)*.12);
    const group=new THREE.Group();group.position.set(x,.1,z);island.add(group);
    box(mats.timber,0,.18,0,.12,.36,.12,"savings",group);
    const crowns=[
      make(cone,mats.neutral,0,.55,0,.36,.65,.36,"savings",group),
      make(cone,mats.neutral,0,.84,0,.29,.59,.29,"savings",group),
      make(cone,mats.neutral,0,1.08,0,.21,.5,.21,"savings",group),
    ];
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
  // Decorative sun and ambient fill are not financial signals.
  const sun=make(sphere,mats.sun,7,7.8,-5,.65,.65,.65);sun.castShadow=false;
  const selectedMarker=ring(mats.marker,0,0,0,.27);
  selectedMarker.rotation.x=-Math.PI/2;
  scene.add(new THREE.HemisphereLight("#e5f4ff","#8a9471",2.05));
  const key=new THREE.DirectionalLight("#fff1cf",2.65);
  key.position.set(5.5,10,7.5);key.castShadow=true;
  key.shadow.camera.left=-8;key.shadow.camera.right=8;key.shadow.camera.top=8;key.shadow.camera.bottom=-8;
  key.shadow.camera.near=.5;key.shadow.camera.far=28;key.shadow.normalBias=.035;key.shadow.bias=-.00025;
  scene.add(key);scene.add(key.target);
  const fill=new THREE.DirectionalLight("#a0d0ed",.85);fill.position.set(-6,5,-5);scene.add(fill);
  let flow="neutral";
  const update=(visual,selected)=>{
    const forest=filledLandscapeSlots(visual.savingShare),garden=filledLandscapeSlots(visual.investmentShare);
    trees.forEach(({crowns},i)=>crowns.forEach((mesh,j)=>{mesh.material=forest===null?mats.neutral:i<forest?(j===2?mats.activeTreeLight:mats.activeTree):mats.inactive;}));
    plots.forEach((mesh,i)=>{mesh.material=garden===null?mats.neutral:i<garden?mats.crop:mats.inactive;});
    lakeGauge.visible=visual.liquidShare!==null&&visual.liquidShare>0;
    gaugeBack.material=visual.liquidShare===null?mats.neutral:mats.wall;
    if(visual.liquidShare!==null){lakeGauge.scale.y=Math.max(.001,visual.liquidShare);lakeGauge.position.y=.12+visual.liquidShare*.5;}
    goalBar.visible=visual.goalProgress!==null&&visual.goalProgress>0;
    if(visual.goalProgress!==null){goalBar.scale.x=Math.max(.001,visual.goalProgress);goalBar.position.x=2.3+visual.goalProgress*.5;}
    beacon.visible=glow.visible=visual.budgetWarning;
    flow=visual.flow;
    mats.river.color.set(flow==="negative"?"#bc8166":flow==="positive"?"#46adba":"#8faebc");
    glints.forEach(mesh=>{mesh.visible=flow!=="neutral";});
    const point=REGION_POINTS[selected]??REGION_POINTS.overview;
    selectedMarker.position.set(point[0],point[1]+.08,point[2]);
  };
  const animate=(seconds,ambient)=>{
    glints.forEach(mesh=>{
      const t=(mesh.userData.phase+(ambient?seconds*.16:0))%1;
      const p=riverCurve.getPoint(t),tangent=riverCurve.getTangent(t);
      mesh.position.set(p.x,.19,p.z);mesh.rotation.y=Math.atan2(tangent.x,tangent.z);
    });
    const wave=ambient?Math.sin(seconds*1.8):0;
    rippleA.scale.set(.68+wave*.10,(.68+wave*.10)*.68,1);
    rippleB.scale.set(.96+wave*.065,(.96+wave*.065)*.68,1);
    trees.forEach(({group},i)=>{group.rotation.z=ambient?Math.sin(seconds*1.1+i)*.018:0;});
    flag.rotation.y=ambient?Math.sin(seconds*2.5)*.16:0;
    glow.scale.setScalar(.27+(ambient?(Math.sin(seconds*2)+1)*.035:0));
  };
  const snapshot=()=>({
    treeSlots:trees.length,investmentSlots:plots.length,
    coloredTrees:trees.filter(t=>t.crowns[0].material===mats.activeTree).length,
    coloredPlots:plots.filter(p=>p.material===mats.crop).length,
    liquidVisible:lakeGauge.visible,goalVisible:goalBar.visible,warningVisible:beacon.visible,
    visibleRegions:[...new Set(zoneMeshes.map(m=>m.userData.zone))].sort(),
    flow,
  });
  const dispose=()=>{
    key.shadow.dispose();
    ownedGeometries.forEach(g=>g.dispose());ownedMaterials.forEach(m=>m.dispose());
    scene.clear();
  };
  return {scene,key,zoneMeshes,update,animate,snapshot,dispose};
}
