import * as THREE from "three";
import { ROAD, ROAD_LENGTH, RIVER_POINTS, BOAT_SPEED, WHEEL_RADIUS, CAR_DESKTOP_COUNT, CAR_COMPACT_COUNT, sampleRoadPose, carRouteDistance, wheelRoll, wrapDistance } from "./landscapeVehiclePaths";

export function makeLandscapeRiverCurve(){
  return new THREE.CatmullRomCurve3(RIVER_POINTS.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
}

/** Two lanes on the SAME river used by the water mesh, with rounded turns
 * inside its bounds. Stay away from the lake mouth and waterfall. */
export function makeBoatRoute(river){
  const points=[],start=.24,end=.77,lane=.087,samples=10;
  const lanePoint=(t,offset,forward=0)=>{
    const p=river.getPointAt(t),v=river.getTangentAt(t);
    p.x+=v.z*offset+v.x*forward;p.z-=v.x*offset-v.z*forward;p.y=.145;
    return p;
  };
  for(let i=0;i<=samples;i++)points.push(lanePoint(start+(end-start)*i/samples,lane));
  points.push(lanePoint(end,0,lane));
  for(let i=samples;i>=0;i--)points.push(lanePoint(start+(end-start)*i/samples,-lane));
  points.push(lanePoint(start,0,-lane));
  return new THREE.CatmullRomCurve3(points,true,"centripetal");
}

export function sampleBoatPose(route,seconds,point=new THREE.Vector3(),tangent=new THREE.Vector3()){
  const time=Number.isFinite(seconds)?Math.max(0,seconds):0;
  const length=route.getLength(),t=wrapDistance(time*BOAT_SPEED+length*.12,length)/length;
  route.getPointAt(t,point);route.getTangentAt(t,tangent);
  return {x:point.x,y:point.y,z:point.z,heading:Math.atan2(tangent.x,tangent.z)};
}

function roadGeometry(){
  const vertices=[],indices=[];
  for(let i=0;i<=ROAD.segments;i++){
    const p=sampleRoadPose(ROAD_LENGTH*i/ROAD.segments);
    const nx=Math.cos(p.heading),nz=-Math.sin(p.heading);
    vertices.push(p.x+nx*ROAD.halfWidth,p.y,p.z+nz*ROAD.halfWidth,p.x-nx*ROAD.halfWidth,p.y,p.z-nz*ROAD.halfWidth);
    if(i<ROAD.segments){const a=i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

/** Fixed low-poly road and vehicles, three instanced batches plus one road.
 * No pick targets, textures, external assets, independent animation owner or
 * finance-dependent activity. Local travel clock avoids catch-up after pauses. */
export function makeLandscapeTransport(parent,river,{compact=false}={}){
  const carCount=compact?CAR_COMPACT_COUNT:CAR_DESKTOP_COUNT,boatCount=1;
  const owned=[],own=object=>{owned.push(object);return object;};
  let disposed=false,enabled=true,economy=false,moving=false,travel=0,lastTime=0,nightlight=0;
  const dispose=()=>{
    if(disposed)return;disposed=true;
    while(owned.length){
      const object=owned.pop();
      try{if(object.isObject3D)object.removeFromParent();}catch{/* independent release */}
      try{object.dispose();}catch{/* independent release */}
    }
  };
  try{
    const roadGeo=own(roadGeometry()),roadMat=own(new THREE.MeshStandardMaterial({color:"#b3afa3",roughness:.95,side:THREE.DoubleSide}));
    const road=new THREE.Mesh(roadGeo,roadMat);
    road.name="landscape-transport-road";road.userData.decorative=true;road.raycast=()=>{};
    road.castShadow=false;road.receiveShadow=true;parent.add(road);
    // Mesh does not own its material/geometry; register only DOM removal.
    own({dispose:()=>road.removeFromParent()});
    const route=makeBoatRoute(river);
    const block=own(new THREE.BoxGeometry(1,1,1));
    const tireGeo=own(new THREE.CylinderGeometry(1,1,1,8));
    const hullGeo=own(new THREE.CylinderGeometry(1,.72,1,6));
    const material=own(new THREE.MeshStandardMaterial({color:"#ffffff",roughness:.83,flatShading:true}));
    // 9 boxes/car: body, cabin, windshield, 2 lamps, 4 rotating hub marks.
    // Boat has cabin, roof and two wake strips. Wake strips collapse when static.
    const boxes=own(new THREE.InstancedMesh(block,material,carCount*9+4));
    const wheels=own(new THREE.InstancedMesh(tireGeo,material,carCount*4));
    const hull=own(new THREE.InstancedMesh(hullGeo,material,boatCount));
    const batches=[boxes,wheels,hull];
    const headlightMat=own(new THREE.MeshBasicMaterial({color:"#fff4c8",transparent:true,opacity:0,depthWrite:false}));
    const headlights=own(new THREE.InstancedMesh(block,headlightMat,carCount*2));
    headlights.name="landscape-transport-headlights";headlights.userData.decorative=true;headlights.raycast=()=>{};
    headlights.instanceMatrix.setUsage(THREE.DynamicDrawUsage);headlights.frustumCulled=false;
    headlights.castShadow=false;headlights.receiveShadow=false;headlights.visible=false;parent.add(headlights);
    const syncHeadlights=()=>{headlights.visible=enabled&&nightlight>.01;headlightMat.opacity=nightlight;};
    for(const mesh of batches){
      mesh.name="landscape-transport";mesh.userData.decorative=true;mesh.raycast=()=>{};
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;
      mesh.castShadow=false;mesh.receiveShadow=true;parent.add(mesh);
    }
    const color=new THREE.Color();
    const tint=(mesh,index,value)=>mesh.setColorAt(index,color.set(value));
    for(let i=0;i<carCount;i++){
      const base=i*9;
      tint(boxes,base,i===0?"#b8664b":"#537f92");
      tint(boxes,base+1,i===0?"#e1b18a":"#b8d1d4");
      tint(boxes,base+2,"#34586c");
      tint(boxes,base+3,"#fff2b5");tint(boxes,base+4,"#fff2b5");
      for(let j=0;j<4;j++){tint(boxes,base+5+j,"#d8d7cc");tint(wheels,i*4+j,"#39444a");}
    }
    const boatBase=carCount*9;
    tint(hull,0,"#997050");tint(boxes,boatBase,"#f1dfbd");tint(boxes,boatBase+1,"#527c8c");
    tint(boxes,boatBase+2,"#deeeee");tint(boxes,boatBase+3,"#deeeee");
    for(const mesh of batches)mesh.instanceColor.needsUpdate=true;
    const root=new THREE.Object3D(),part=new THREE.Object3D(),matrix=new THREE.Matrix4();
    const point=new THREE.Vector3(),tangent=new THREE.Vector3();
    const place=(mesh,index,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,order="XYZ")=>{
      part.position.set(x,y,z);part.scale.set(sx,sy,sz);part.rotation.set(rx,ry,rz,order);part.updateMatrix();
      matrix.multiplyMatrices(root.matrix,part.matrix);mesh.setMatrixAt(index,matrix);
    };
    const locate=pose=>{root.position.set(pose.x,pose.y,pose.z);root.rotation.set(0,pose.heading,0);root.updateMatrix();};
    const paint=active=>{
      moving=active;
      const roll=wheelRoll(travel);
      for(let i=0;i<carCount;i++){
        locate(sampleRoadPose(carRouteDistance(i,travel)));
        const base=i*9;
        place(boxes,base,0,.088,0,.152,.075,.26);
        place(boxes,base+1,0,.151,-.025,.11,.065,.136);
        place(boxes,base+2,0,.15,.046,.10,.045,.012);
        for(let j=0;j<2;j++){
          const x=j===0?-.048:.048;
          place(boxes,base+3+j,x,.093,.135,.033,.022,.012);
          place(headlights,i*2+j,x,.093,.145,.031,.02,.006);
        }
        for(let j=0;j<4;j++){
          const sign=j%2===0?-1:1,x=sign*.077,z=j<2?-.079:.079;
          // Cylinder local Y is rotated onto the axle; hub mark makes roll visible.
          place(wheels,i*4+j,x,WHEEL_RADIUS,z,WHEEL_RADIUS,.037,WHEEL_RADIUS,0,roll,Math.PI/2,"ZYX");
          place(boxes,base+5+j,sign*.098,WHEEL_RADIUS,z,.008,.063,.014,-roll);
        }
      }
      locate(sampleBoatPose(route,travel,point,tangent));
      // Hull half width .083, half length .155. Float above water surface.
      place(hull,0,0,.036,0,.083,.074,.155);
      place(boxes,boatBase,0,.096,-.018,.091,.055,.11);
      place(boxes,boatBase+1,0,.13,-.018,.115,.022,.13);
      for(let j=0;j<2;j++){
        const sign=j===0?-1:1;
        place(boxes,boatBase+2+j,sign*.057,.009,-.192,active?.012:0,active?.006:0,active?.085:0,0,-sign*.30);
      }
      for(const mesh of batches)mesh.instanceMatrix.needsUpdate=true;
      headlights.instanceMatrix.needsUpdate=true;
    };
    paint(false);
    return {
      animate(t,ambient){
        if(disposed)return;
        const now=Number.isFinite(t)&&t>=0?t:lastTime;
        const dt=Math.max(0,Math.min(.12,now-lastTime));lastTime=now;
        if(!enabled||economy)return;
        if(ambient){travel+=dt;if(dt>0||!moving)paint(true);}
        else if(moving)paint(false);
      },
      setTier(tier){
        if(disposed)return;
        const next=tier==="economy";if(next===economy)return;
        economy=next;if(economy&&moving)paint(false);
      },
      setWetRoad(wet){
        if(disposed)return;
        roadMat.roughness=wet?.37:.95;
        roadMat.envMapIntensity=wet?1.16:1;
        roadMat.color.set(wet?"#90979b":"#b3afa3");
      },
      roadReactionSnapshot(){return {roughness:roadMat.roughness,reflection:roadMat.envMapIntensity,color:roadMat.color.getHexString()};},
      setNightlight(strength){
        if(disposed)return;
        nightlight=Number.isFinite(strength)?Math.max(0,Math.min(1,strength)):0;
        syncHeadlights();
      },
      setEnabled(next){
        if(disposed||enabled===Boolean(next))return false;
        enabled=Boolean(next);if(!enabled&&moving)paint(false);
        for(const mesh of batches)mesh.visible=enabled;
        syncHeadlights();return true;
      },
      snapshot(){
        return {carCount,boatCount,batches:3,roadTriangles:ROAD.segments*2,
          vehicleTriangles:(carCount*9+4)*12+carCount*4*32+24,
          visible:enabled&&!disposed,economy,moving,travel,wakeVisible:enabled&&moving&&!disposed,
          headlightsVisible:headlights.visible&&!disposed,headlightStrength:nightlight,headlightCount:carCount*2,headlightTriangles:carCount*2*12,
          boxes:Array.from(boxes.instanceMatrix.array),wheels:Array.from(wheels.instanceMatrix.array),hull:Array.from(hull.instanceMatrix.array)};
      },
      dispose,
    };
  }catch(error){dispose();throw error;}
}
