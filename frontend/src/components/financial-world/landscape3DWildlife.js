import * as THREE from "three";
import { wildlifeRoutes, wildlifeCounts, sampleWildlifePose } from "./landscapeWildlifePaths";

/** Two fixed batches: low-poly bodies/heads and triangular wings/tails/beaks.
 * Fish are deliberately near-surface: existing lake is opaque, and its
 * financial material is not changed to make an underwater layer visible. */
export function makeLandscapeWildlife(parent,{compact=false}={}){
  const routes=wildlifeRoutes(compact),counts=wildlifeCounts(compact);
  const bodyCount=counts.bird*2+counts.butterfly+counts.fish+counts.duck*2;
  const wingCount=counts.bird*2+counts.butterfly*2+counts.fish+counts.duck;
  const owned=[],own=object=>{owned.push(object);return object;};
  let disposed=false,enabled=true,economy=false,moving=false,travel=0,lastTime=0,flightMotion=1;
  const dispose=()=>{
    if(disposed)return;disposed=true;
    while(owned.length){
      const object=owned.pop();
      try{if(object.isObject3D)object.removeFromParent();}catch{/* independent release */}
      try{object.dispose();}catch{/* independent release */}
    }
  };
  try{
    const bodyGeo=own(new THREE.IcosahedronGeometry(1,0));
    const wingGeo=own(new THREE.BufferGeometry());
    wingGeo.setAttribute("position",new THREE.Float32BufferAttribute([0,0,-.5,1,0,0,0,0,.5],3));
    wingGeo.computeVertexNormals();
    const bodyMat=own(new THREE.MeshStandardMaterial({color:"#ffffff",roughness:.86,flatShading:true}));
    const wingMat=own(new THREE.MeshStandardMaterial({color:"#ffffff",roughness:.9,flatShading:true,side:THREE.DoubleSide}));
    const bodies=own(new THREE.InstancedMesh(bodyGeo,bodyMat,bodyCount));
    const wings=own(new THREE.InstancedMesh(wingGeo,wingMat,wingCount));
    const batches=[bodies,wings];
    for(const mesh of batches){
      mesh.name="landscape-wildlife";mesh.userData.decorative=true;mesh.raycast=()=>{};
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.frustumCulled=false;
      mesh.castShadow=false;mesh.receiveShadow=true;parent.add(mesh);
    }
    const color=new THREE.Color();
    let bi=0,wi=0;
    const actors=routes.map((route,i)=>{
      const b=bi,w=wi,tint=(mesh,index,value)=>mesh.setColorAt(index,color.set(value));
      switch(route.kind){
        case "bird":
          tint(bodies,bi++,"#e2e1d7");tint(bodies,bi++,"#f0eee4");
          tint(wings,wi++,"#657786");tint(wings,wi++,"#657786");break;
        case "butterfly": {
          const shade=["#e2ae66","#b795cc","#e1c2a0"][i%3];
          tint(bodies,bi++,"#5d5147");tint(wings,wi++,shade);tint(wings,wi++,shade);break;
        }
        case "fish": {
          const shade=["#d29b75","#9fb8c4","#d6c9ae"][i%3];
          tint(bodies,bi++,shade);tint(wings,wi++,shade);break;
        }
        case "duck":
          tint(bodies,bi++,"#e5dbbc");tint(bodies,bi++,"#718e76");
          tint(wings,wi++,"#d5ab63");break;
      }
      return {route,b,w};
    });
    for(const mesh of batches)mesh.instanceColor.needsUpdate=true;
    const root=new THREE.Object3D(),part=new THREE.Object3D(),matrix=new THREE.Matrix4();
    const place=(mesh,index,x,y,z,sx,sy,sz,yaw=0,roll=0)=>{
      part.position.set(x,y,z);part.scale.set(sx,sy,sz);part.rotation.set(0,yaw,roll,"ZYX");part.updateMatrix();
      matrix.multiplyMatrices(root.matrix,part.matrix);mesh.setMatrixAt(index,matrix);
    };
    // Positive scales only: opposite wings are rotated rather than mirrored.
    const pair=(w,offset,span,chord,angle)=>{
      place(wings,w,offset,0,0,span,1,chord,0,angle);
      place(wings,w+1,-offset,0,0,span,1,chord,Math.PI,-angle);
    };
    const paint=active=>{
      moving=active;
      for(const {route,b,w} of actors){
        const p=sampleWildlifePose(route,travel,active);
        const flying=route.kind==="bird"||route.kind==="butterfly";
        // Attenuate only wing/bob amplitude. Route phase and horizontal speed
        // stay unchanged, so clearing weather leaves no old motion history.
        const y=flying?route.y+(p.y-route.y)*flightMotion:p.y;
        const flap=flying?p.flap*flightMotion:p.flap;
        root.position.set(p.x,y,p.z);root.rotation.set(0,p.heading,0);root.updateMatrix();
        switch(route.kind){
          case "bird":
            place(bodies,b,0,0,0,.037,.035,.09);
            place(bodies,b+1,0,.021,.077,.029,.028,.034);
            pair(w,.018,.175,.105,flap*.58);break;
          case "butterfly":
            place(bodies,b,0,0,0,.012,.012,.041);
            pair(w,.005,.087,.078,.25+flap*.60);break;
          case "fish":
            place(bodies,b,0,0,0,.038,.033,.091);
            place(wings,w,0,.015,-.069,.082,1,.062,Math.PI/2+p.flap*.32);break;
          case "duck":
            place(bodies,b,0,.041,0,.064,.056,.104);
            place(bodies,b+1,0,.105,.067,.043,.047,.049);
            place(wings,w,0,.094,.102,.055,1,.043,-Math.PI/2);break;
        }
      }
      for(const mesh of batches)mesh.instanceMatrix.needsUpdate=true;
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
      setFlightMotion(strength){
        if(disposed)return;
        const next=Number.isFinite(strength)?Math.max(0,Math.min(1,strength)):1;
        if(next===flightMotion)return;
        flightMotion=next;if(enabled&&moving&&!economy)paint(true);
      },
      setTier(tier){
        if(disposed)return;
        const next=tier==="economy";if(next===economy)return;
        economy=next;if(economy&&moving)paint(false);
      },
      setEnabled(next){
        if(disposed||enabled===Boolean(next))return false;
        enabled=Boolean(next);if(!enabled&&moving)paint(false);
        for(const mesh of batches)mesh.visible=enabled;
        return true;
      },
      snapshot(){
        return {counts:{...counts},batches:2,triangles:bodyCount*20+wingCount,
          bodyCount,wingCount,visible:enabled&&!disposed,economy,moving,travel,
          bodies:Array.from(bodies.instanceMatrix.array),wings:Array.from(wings.instanceMatrix.array)};
      },
      dispose,
    };
  }catch(error){dispose();throw error;}
}
