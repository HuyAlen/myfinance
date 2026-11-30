import * as THREE from "three";
import { makeLandscapeDiorama, REGION_POINTS } from "./landscape3DGeometry";
import { makeLandscapeEnvironment } from "./landscape3DDetail";
import { INITIAL_CAMERA_POSE, CAMERA_TRANSITION_SECONDS, clampOrbit, changeLandscapePose, focusLandscapePose, interpolateLandscapePose } from "./landscape3DCamera";
import { FINANCIAL_WORLD_ZONES } from "./financialWorldZones";

const neutral={liquidShare:null,savingShare:null,investmentShare:null,goalProgress:null,flow:"neutral",budgetWarning:false};
const NS="http://www.w3.org/2000/svg";

// This module is loaded only by the mounted financial-landscape renderer.
export function createLandscape3D(host, onSelect, onFailure, onInteract = () => {}) {
  const compact=window.matchMedia("(pointer: coarse)").matches || host.clientWidth<880;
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,compact?1:1.5));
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
    if(disposed||failed)return;
    try{updateCamera();renderer.render(world.scene,camera);updateLeaders();}catch{fail();}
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
    transition={from:pose,to:next,elapsed:0};
  };
  const advanceCamera=(dt)=>{
    if(!transition)return;
    transition.elapsed+=dt;
    const progress=Math.min(1,transition.elapsed/CAMERA_TRANSITION_SECONDS);
    pose=interpolateLandscapePose(transition.from,transition.to,progress);
    if(progress===1)transition=null;
  };
  const stopCamera=()=>{transition=null;onInteract();};
  const tick=(now)=>{
    frame=0;
    if(disposed||failed||!running||document.visibilityState!=="visible")return;
    if(now-lastFrame>= (compact?50:33)){
      const dt=lastFrame?Math.min(.08,(now-lastFrame)/1000):0;
      elapsed+=dt;advanceCamera(dt);
      lastFrame=now;world.animate(elapsed,true);draw();
    }
    if(!failed&&!disposed&&running)frame=requestAnimationFrame(tick);
  };
  const setRunning=(next)=>{
    running=next;cancel();lastFrame=0;
    if(running&&document.visibilityState==="visible"&&!failed&&!disposed)frame=requestAnimationFrame(tick);
    else {if(transition){pose=transition.to;transition=null;}world.animate(elapsed,false);draw();}
  };
  const onVisibility=()=>{if(document.visibilityState!=="visible"){cancel();lastFrame=0;}else if(running&&!frame&&!failed&&!disposed){lastFrame=0;frame=requestAnimationFrame(tick);}};
  const down=e=>{
    if(e.button!==0||e.pointerType==="touch")return;
    stopCamera();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    canvas.setPointerCapture(e.pointerId);
  };
  const move=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>5)drag.moved=true;
    if(drag.moved){
      const orbit=pose.orbit;
      pose={...pose,orbit:clampOrbit({...orbit,azimuth:orbit.azimuth-(e.clientX-drag.x)*.008,elevation:orbit.elevation+(e.clientY-drag.y)*.006})};
      draw();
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
    if(!drag||drag.id!==e.pointerId)return;
    const moved=drag.moved;drag=null;
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(!moved)pick(e);
  };
  const clearDrag=()=>{drag=null;};
  const wheel=e=>{
    // Do not capture normal page scrolling. Ctrl/Command + wheel is intentional zoom.
    if(!e.ctrlKey&&!e.metaKey)return;
    e.preventDefault();
    stopCamera();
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
    if(disposed)return;disposed=true;cancel();observer.disconnect();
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
