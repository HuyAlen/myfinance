import * as THREE from "three";
import { makeLandscapeDiorama, REGION_POINTS } from "./landscape3DGeometry";
import { makeLandscapeEnvironment } from "./landscape3DDetail";
import { INITIAL_CAMERA_POSE, CAMERA_TRANSITION_SECONDS, clampOrbit, changeLandscapePose, focusLandscapePose, interpolateLandscapePose } from "./landscape3DCamera";
import { FINANCIAL_WORLD_ZONES } from "./financialWorldZones";
import { COMPACT_IDLE_MS, isCompactLandscape, landscapeRenderBudget, sampleLandscapePressure, shouldRenderLandscapeFrame } from "./landscapeMobilePolicy";
import { applyLandscapeTouch, emptyLandscapeTouch } from "./landscapeTouch";

const neutral={liquidShare:null,savingShare:null,investmentShare:null,goalProgress:null,flow:"neutral",budgetWarning:false};
const NS="http://www.w3.org/2000/svg";

// This module is loaded only by the mounted financial-landscape renderer.
export function createLandscape3D(host, onSelect, onFailure, onInteract = () => {}) {
  const compact=isCompactLandscape(window.matchMedia("(any-pointer: coarse)").matches,host.clientWidth,navigator.deviceMemory);
  let tier=compact?"compact":"desktop",budget=landscapeRenderBudget(tier),slowFrames=0;
  let activeUntil=0,manualDirty=false,warmupFrames=3;
  let touchEnabled=false,touch=emptyLandscapeTouch();
  const renderer=new THREE.WebGLRenderer({antialias:!compact,alpha:true,powerPreference:"low-power",failIfMajorPerformanceCaveat:true});
  let world,environment;
  try {
    world=makeLandscapeDiorama({compact});
    environment=makeLandscapeEnvironment();
    world.scene.environment=environment;
    world.scene.environmentIntensity=.72;
  } catch(error) {environment?.dispose();world?.dispose();renderer.dispose();renderer.forceContextLoss();throw error;}
  const canvas=renderer.domElement;
  canvas.setAttribute("aria-hidden","true");
  canvas.setAttribute("data-landscape-webgl-canvas","true");
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,budget.pixelRatio));
  canvas.setAttribute("data-landscape-render-tier",tier);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.03;
  world.key.shadow.mapSize.set(compact?512:1024,compact?512:1024);
  const camera=new THREE.PerspectiveCamera(39,1,.1,100);
  const target=new THREE.Vector3(...INITIAL_CAMERA_POSE.target);
  const raycaster=new THREE.Raycaster();
  const pointer=new THREE.Vector2();
  const projection=new THREE.Vector3();
  let pose=changeLandscapePose(INITIAL_CAMERA_POSE,"reset"),transition=null,selectedRegion="overview";
  let running=false,frame=0,disposed=false,failed=false,lastFrame=0,elapsed=0,drag=null;
  const leaders=document.createElementNS(NS,"svg");
  leaders.setAttribute("viewBox","0 0 1000 520");
  leaders.setAttribute("aria-hidden","true");
  leaders.setAttribute("data-landscape-3d-leaders","true");
  const lines=FINANCIAL_WORLD_ZONES.map(zone=>{
    const line=document.createElementNS(NS,"line"),dot=document.createElementNS(NS,"circle");
    line.setAttribute("stroke","#e9f6fa");line.setAttribute("stroke-width","1.75");line.setAttribute("stroke-dasharray","3 3");
    dot.setAttribute("r","3");dot.setAttribute("fill","#f7ffff");dot.setAttribute("stroke","#557b83");
    leaders.append(line,dot);return {zone,line,dot};
  });
  host.append(canvas,leaders);
  const cancel=()=>{if(frame){cancelAnimationFrame(frame);frame=0;}};
  const fail=()=>{if(disposed||failed)return;failed=true;cancel();onFailure();};
  const updateCamera=()=>{
    const orbit=clampOrbit(pose.orbit);
    target.set(...pose.target);
    const r=orbit.distance*Math.cos(orbit.elevation);
    camera.position.set(target.x+Math.sin(orbit.azimuth)*r,Math.sin(orbit.elevation)*orbit.distance+target.y,target.z+Math.cos(orbit.azimuth)*r);
    camera.lookAt(target);camera.updateMatrixWorld();
  };
  const updateLeaders=()=>{
    for(const {zone,line,dot} of lines){
      projection.fromArray(REGION_POINTS[zone.id]).project(camera);
      const visible=projection.z>=-1&&projection.z<=1&&Math.abs(projection.x)<=1&&Math.abs(projection.y)<=1;
      line.style.display=dot.style.display=visible?"":"none";
      if(!visible)continue;
      const x=(projection.x+1)*500,y=(1-projection.y)*260;
      const a=zone.anchor;
      const highlighted=zone.id===selectedRegion;
      line.setAttribute("stroke",highlighted?"#236b8e":"#e9f6fa");
      line.setAttribute("stroke-width",highlighted?"2.4":"1.75");
      dot.setAttribute("r",highlighted?"4.5":"3");
      line.setAttribute("x1",String(a.side==="left"?a.x+91:a.side==="right"?a.x-91:a.x));
      line.setAttribute("y1",String(a.side==="center"?a.y+(zone.id==="overview"?26:-24):a.y));
      line.setAttribute("x2",String(x));line.setAttribute("y2",String(y));
      dot.setAttribute("cx",String(x));dot.setAttribute("cy",String(y));
    }
  };
  const draw=()=>{
    if(disposed||failed)return null;
    const start=performance.now();
    try{updateCamera();renderer.render(world.scene,camera);updateLeaders();return performance.now()-start;}catch{fail();return null;}
  };
  const applyTier=(next)=>{
    if(next===tier)return;
    tier=next;budget=landscapeRenderBudget(tier);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,budget.pixelRatio));
    renderer.shadowMap.enabled=budget.shadows;
    // Three.js recompiles materials after a renderer shadow configuration change.
    world.scene.traverse(obj=>{if(obj.isMesh){for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){if(m)m.needsUpdate=true;}}});
    canvas.setAttribute("data-landscape-render-tier",tier);
  };
  const resize=()=>{
    if(disposed||failed)return;
    const w=host.clientWidth,h=host.clientHeight;
    if(w<2||h<2)return;
    camera.aspect=w/h;
    // Keep the entire island in frame at narrower aspect ratios.
    camera.fov=w/h<1.5?48:39;camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);draw();
  };
  // Reuse the existing visibility-gated animation loop; no second RAF chain.
  const transitionTo=(next)=>{
    if(disposed||failed)return;
    if(!running||document.visibilityState!=="visible"){
      pose=next;transition=null;draw();return;
    }
    transition={from:pose,to:next,elapsed:0};wake();
  };
  const advanceCamera=(dt)=>{
    if(!transition)return;
    transition.elapsed+=dt;
    const progress=Math.min(1,transition.elapsed/CAMERA_TRANSITION_SECONDS);
    pose=interpolateLandscapePose(transition.from,transition.to,progress);
    if(progress===1)transition=null;
  };
  const stopCamera=()=>{transition=null;onInteract();};
  const wantsFrame=(now)=>shouldRenderLandscapeFrame({
    disposed,failed,visible:document.visibilityState==="visible",running,compact,now,activeUntil,transitioning:transition!==null,dirty:manualDirty,
  });
  // A single scheduled frame owner for ambient animation, transitions and
  // coalesced touch paints. Idle compact scenes schedule no frames at all.
  const schedule=()=>{if(!frame&&wantsFrame(performance.now()))frame=requestAnimationFrame(tick);};
  const wake=()=>{if(compact)activeUntil=performance.now()+COMPACT_IDLE_MS;schedule();};
  const queueTouchPaint=()=>{manualDirty=true;wake();};
  const tick=(now)=>{
    frame=0;
    if(!wantsFrame(now)){lastFrame=0;return;}
    const animated=running&&(!compact||transition!==null||now<activeUntil);
    if(!lastFrame||now-lastFrame>=budget.intervalMs){
      const gap=lastFrame?now-lastFrame:0;
      const dt=lastFrame?Math.min(.08,gap/1000):0;
      if(animated){elapsed+=dt;advanceCamera(dt);world.animate(elapsed,true);}
      manualDirty=false;
      const submit=draw();
      if(animated&&compact&&gap>0&&submit!==null&&!failed){
        if(warmupFrames>0)warmupFrames--;
        else {
          const sampled=sampleLandscapePressure(tier,slowFrames,gap,submit);
          slowFrames=sampled.streak;
          if(sampled.tier!==tier)applyTier(sampled.tier);
        }
      }
      lastFrame=now;
    }
    if(wantsFrame(now))schedule();else{lastFrame=0;slowFrames=0;warmupFrames=3;}
  };
  const setRunning=(next)=>{
    running=next;cancel();lastFrame=0;slowFrames=0;warmupFrames=3;manualDirty=false;
    if(running&&document.visibilityState==="visible"&&!failed&&!disposed)wake();
    else {if(transition){pose=transition.to;transition=null;}world.animate(elapsed,false);draw();}
  };
  const onVisibility=()=>{
    if(document.visibilityState!=="visible"){cancel();lastFrame=0;slowFrames=0;warmupFrames=3;clearTouch();clearMouse();}
    else if(!failed&&!disposed){draw();if(running)wake();else schedule();}
  };
  const pointOf=e=>({id:e.pointerId,x:e.clientX,y:e.clientY});
  const release=id=>{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);};
  const clearTouch=()=>{
    const ids=touch.points.map(p=>p.id);touch=emptyLandscapeTouch();
    for(const id of ids)release(id);
  };
  const clearMouse=()=>{const id=drag?.id;drag=null;if(id!==undefined)release(id);};
  const setTouchEnabled=next=>{touchEnabled=Boolean(next);if(!touchEnabled)clearTouch();};
  const down=e=>{
    if(e.pointerType==="touch"){
      if(!touchEnabled||drag||touch.points.length>=2||touch.points.some(p=>p.id===e.pointerId))return;
      e.preventDefault();stopCamera();
      touch=applyLandscapeTouch(touch,{kind:"down",point:pointOf(e)},pose.orbit).state;
      canvas.setPointerCapture(e.pointerId);wake();return;
    }
    if(e.button!==0||touch.points.length)return;
    stopCamera();wake();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    canvas.setPointerCapture(e.pointerId);
  };
  const move=e=>{
    if(e.pointerType==="touch"){
      if(!touchEnabled||!touch.points.some(p=>p.id===e.pointerId))return;
      e.preventDefault();
      const result=applyLandscapeTouch(touch,{kind:"move",point:pointOf(e)},pose.orbit);
      touch=result.state;
      if(result.changed){pose={...pose,orbit:result.orbit};queueTouchPaint();}
      return;
    }
    if(!drag||drag.id!==e.pointerId)return;
    if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5)drag.moved=true;
    if(drag.moved){
      const orbit=pose.orbit;
      pose={...pose,orbit:clampOrbit({...orbit,azimuth:orbit.azimuth-(e.clientX-drag.x)*.008,elevation:orbit.elevation+(e.clientY-drag.y)*.006})};
      draw();wake();
    }
    drag.x=e.clientX;drag.y=e.clientY;
  };
  const pick=(e)=>{
    const rect=canvas.getBoundingClientRect();if(rect.width<=0||rect.height<=0)return;
    pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);
    raycaster.setFromCamera(pointer,camera);
    const hit=raycaster.intersectObjects(world.zoneMeshes.filter(m=>m.visible),false)[0];
    if(hit?.object.userData.zone)onSelect(hit.object.userData.zone);
  };
  const up=e=>{
    if(e.pointerType==="touch"){
      if(!touch.points.some(p=>p.id===e.pointerId))return;
      const result=applyLandscapeTouch(touch,{kind:"up",point:pointOf(e)},pose.orbit);
      touch=result.state;release(e.pointerId);
      // A touch tap selects a landmark only when no drag or pinch occurred.
      if(result.pick){draw();pick(e);}
      return;
    }
    if(!drag||drag.id!==e.pointerId)return;
    const moved=drag.moved;drag=null;
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(!moved)pick(e);
  };
  const clearDrag=e=>{
    if(touch.points.some(p=>p.id===e.pointerId))clearTouch();
    if(drag?.id===e.pointerId)clearMouse();
  };
  const wheel=e=>{
    // Do not capture normal page scrolling. Ctrl/Command + wheel is intentional zoom.
    if(!e.ctrlKey&&!e.metaKey)return;
    e.preventDefault();
    stopCamera();wake();
    const orbit=pose.orbit;
    pose={...pose,orbit:clampOrbit({...orbit,distance:orbit.distance*Math.exp(Math.max(-100,Math.min(100,e.deltaY))*.003)})};draw();
  };
  const lost=e=>{e.preventDefault();fail();};
  canvas.addEventListener("pointerdown",down);canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerup",up);
  canvas.addEventListener("pointercancel",clearDrag);canvas.addEventListener("lostpointercapture",clearDrag);
  canvas.addEventListener("wheel",wheel,{passive:false});
  canvas.addEventListener("webglcontextlost",lost);
  document.addEventListener("visibilitychange",onVisibility);
  const observer=new ResizeObserver(resize);observer.observe(host);
  const dispose=()=>{
    if(disposed)return;disposed=true;cancel();clearTouch();clearMouse();observer.disconnect();
    document.removeEventListener("visibilitychange",onVisibility);
    canvas.removeEventListener("pointerdown",down);canvas.removeEventListener("pointermove",move);canvas.removeEventListener("pointerup",up);
    canvas.removeEventListener("pointercancel",clearDrag);canvas.removeEventListener("lostpointercapture",clearDrag);
    canvas.removeEventListener("wheel",wheel);canvas.removeEventListener("webglcontextlost",lost);
    world.scene.environment=null;environment.dispose();world.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();leaders.remove();
  };
  world.update(neutral,"overview");world.animate(0,false);resize();
  return {
    update(visual,selected,weather="neutral"){if(disposed||failed)return;selectedRegion=selected;world.update(visual,selected,weather);draw();},
    setRunning,
    setTouchEnabled,
    command(action,zone){
      if(disposed||failed)return;
      if(action==="focus"){
        const point=REGION_POINTS[zone]??REGION_POINTS.overview;
        transitionTo(focusLandscapePose(point,!zone||zone==="overview"));return;
      }
      transitionTo(changeLandscapePose(transition?.to??pose,action));
    },
    dispose,
  };
}
