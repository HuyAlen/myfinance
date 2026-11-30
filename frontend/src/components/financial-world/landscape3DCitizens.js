import * as THREE from "three";
import { CITIZEN_ROUTES, CITIZEN_DESKTOP_COUNT, CITIZEN_COMPACT_COUNT, sampleCitizenPose } from "./landscapeCitizensPaths";

// Two fixed batches: five colored box parts and one faceted head per person.
// 80 triangles per citizen (5*12 + 20), no skeletal rigs, textures or shadows.
// All matrix work reuses local objects. No RAF, timers or network assets.
const shirts=["#b65d49","#477c95","#d5a44b","#8663a1","#3d8a79","#a85f72","#426b88","#c18b4b"];
const trousers=["#344d5e","#4c5a55","#3d495c","#5b4b52"];
const faces=["#eac19b","#bd8b66","#f2d0ad","#936342"];

export function makeLandscapeCitizens(parent,{compact=false}={}){
  const count=compact?CITIZEN_COMPACT_COUNT:CITIZEN_DESKTOP_COUNT;
  const routes=CITIZEN_ROUTES.slice(0,count);
  const owned=[];
  const own=(object)=>{owned.push(object);return object;};
  let disposed=false,enabled=true,economy=false,seconds=0,walking=false;
  const release=()=>{
    if(disposed)return;disposed=true;
    while(owned.length){
      const object=owned.pop();
      try{if(object.isObject3D)object.removeFromParent();}catch{/* independent cleanup */}
      try{object.dispose();}catch{/* independent cleanup */}
    }
  };
  try{
    const block=own(new THREE.BoxGeometry(1,1,1));
    const headGeo=own(new THREE.IcosahedronGeometry(1,0));
    const material=own(new THREE.MeshStandardMaterial({color:"#ffffff",roughness:.88,flatShading:true}));
    const body=own(new THREE.InstancedMesh(block,material,count*5));
    const head=own(new THREE.InstancedMesh(headGeo,material,count));
    const batches=[body,head];
    for(const mesh of batches){
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow=false;mesh.receiveShadow=true;
      // Routes move through a small area. Avoid per-frame bounding recompute.
      mesh.frustumCulled=false;mesh.raycast=()=>{};
      mesh.name="landscape-citizens";
      mesh.userData.decorative=true;
      parent.add(mesh);
    }
    const color=new THREE.Color();
    for(let i=0;i<count;i++){
      const base=i*5;
      body.setColorAt(base,color.set(shirts[i%shirts.length]));
      body.setColorAt(base+1,color.set(trousers[i%trousers.length]));
      body.setColorAt(base+2,color.set(trousers[i%trousers.length]));
      body.setColorAt(base+3,color.set(shirts[i%shirts.length]));
      body.setColorAt(base+4,color.set(shirts[i%shirts.length]));
      head.setColorAt(i,color.set(faces[i%faces.length]));
    }
    body.instanceColor.needsUpdate=true;head.instanceColor.needsUpdate=true;
    const root=new THREE.Object3D(),part=new THREE.Object3D(),matrix=new THREE.Matrix4();
    const place=(mesh,index,x,y,z,sx,sy,sz,rotation=0)=>{
      part.position.set(x,y,z);part.scale.set(sx,sy,sz);
      part.rotation.set(rotation,0,0);part.updateMatrix();
      matrix.multiplyMatrices(root.matrix,part.matrix);mesh.setMatrixAt(index,matrix);
    };
    const limb=(index,x,pivotY,length,width,angle)=>{
      const half=length/2;
      place(body,index,x,pivotY-Math.cos(angle)*half,-Math.sin(angle)*half,width,length,width,angle);
    };
    const paint=(t,walk)=>{
      seconds=t;walking=walk;
      for(let i=0;i<count;i++){
        const pose=sampleCitizenPose(routes[i],t,walk),base=i*5;
        root.position.set(pose.x,pose.y+pose.bob,pose.z);root.rotation.set(0,pose.heading,0);root.updateMatrix();
        place(body,base,0,.235,0,.112,.15,.084);
        limb(base+1,-.032,.16,.16,.047,pose.swing);
        limb(base+2,.032,.16,.16,.047,-pose.swing);
        limb(base+3,-.075,.30,.135,.032,-pose.swing*.72);
        limb(base+4,.075,.30,.135,.032,pose.swing*.72);
        place(head,i,0,.362,0,.058,.064,.056);
      }
      body.instanceMatrix.needsUpdate=true;head.instanceMatrix.needsUpdate=true;
    };
    paint(0,false);
    return {
      animate(t,ambient){
        if(disposed||!enabled||economy)return;
        if(ambient&&Number.isFinite(t)&&t>=0){
          if(t!==seconds||!walking)paint(t,true);
        }else if(walking){paint(seconds,false);}
      },
      setTier(tier){
        if(disposed)return;
        const next=tier==="economy";
        if(next===economy)return;
        economy=next;
        if(economy&&walking)paint(seconds,false);
      },
      setEnabled(next){
        if(disposed||enabled===Boolean(next))return false;
        enabled=Boolean(next);
        for(const mesh of batches)mesh.visible=enabled;
        return true;
      },
      snapshot(){
        return {count,batches:2,triangles:count*80,visible:enabled&&!disposed,economy,walking,
          matrices:Array.from(body.instanceMatrix.array),heads:Array.from(head.instanceMatrix.array)};
      },
      dispose:release,
    };
  }catch(error){release();throw error;}
}
