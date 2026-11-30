import * as THREE from "three";

// Deterministic geometry: no remote assets, no finance-derived visual noise.
export function terrainNoise(x,z,seed=0) {
  const v=Math.sin(x*127.1+z*311.7+seed*74.7)*43758.5453123;
  return v-Math.floor(v);
}

/** Connected ridges and irregular snow line, rather than stacked cones. */
export function makeAlpinePeak(radius,height,seed,compact=false) {
  const sides=compact?20:36, levels=compact?6:10;
  const positions=[],colors=[],indices=[];
  const rock=new THREE.Color("#667d83"), shade=new THREE.Color("#465a67"), sun=new THREE.Color("#a9a8a0"), snow=new THREE.Color("#f0f6f5");
  const color=new THREE.Color();
  for(let row=0;row<=levels;row++){
    const t=row/levels;
    for(let i=0;i<sides;i++){
      const a=i/sides*Math.PI*2;
      const ridges=.86+.17*Math.sin(a*5+seed)+.095*Math.sin(a*9+seed*1.7);
      const noise=terrainNoise(i,row,seed);
      const r=radius*Math.pow(1-t,.88)*ridges*(.9+noise*.19)+.025;
      const bend=Math.sin(t*2.5+seed)*radius*.12*t;
      const y=height*t+(row===0||row===levels?0:(noise-.5)*height*.09);
      positions.push(Math.cos(a)*r+bend,y,Math.sin(a)*r+radius*.12*t);
      color.copy(rock).lerp(noise>.48?sun:shade,Math.abs(noise-.48)*1.38);
      const snowLine=.65+.09*Math.sin(a*5+seed)+.07*(terrainNoise(i,9,seed)-.5);
      if(t>snowLine)color.lerp(snow,Math.min(1,(t-snowLine)*13));
      colors.push(color.r,color.g,color.b);
      if(row<levels){const k=row*sides+i,next=row*sides+(i+1)%sides;indices.push(k,k+sides,next,next,k+sides,next+sides);}
    }
  }
  // Close the small summit ring.
  const top=positions.length/3;
  positions.push(Math.sin(2.5+seed)*radius*.12,height+.025,radius*.12);colors.push(snow.r,snow.g,snow.b);
  for(let i=0;i<sides;i++)indices.push(levels*sides+i,top,levels*sides+(i+1)%sides);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

/** A triangulated, mottled meadow; vertical relief stays below the water/path. */
export function makeMeadow(outline,compact=false){
  const divisions=compact?3:5;
  const ring=outline.flatMap(([x,z],i)=>{
    const [nx,nz]=outline[(i+1)%outline.length];
    return Array.from({length:divisions},(_,j)=>[x+(nx-x)*j/divisions,z+(nz-z)*j/divisions]);
  });
  const positions=[0,.035,0],colors=[],indices=[];
  const grass=new THREE.Color("#85a568"), moss=new THREE.Color("#496f4a"), light=new THREE.Color("#c4d09a");
  colors.push(grass.r,grass.g,grass.b);
  const n=ring.length, steps=compact?3:6;
  for(let row=1;row<=steps;row++){
    ring.forEach(([x,z],i)=>{
      const t=row/steps,v=terrainNoise(i,row,41);
      const y=.035+(row===steps?0:(v-.5)*.028);
      positions.push(x*t,y,z*t);
      const c=grass.clone().lerp(v>.46?light:moss,Math.abs(v-.46)*.68);
      colors.push(c.r,c.g,c.b);
      const a=1+(row-1)*n+i,b=1+(row-1)*n+(i+1)%n;
      if(row===1)indices.push(0,b,a);
      else indices.push(a-n,b-n,a,b-n,b,a);
    });
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return geo;
}

/** Small locally generated HDR-like sky reflection source.
 * This is environment lighting/specular, not a real-time mirror of the scene. */
export function makeLandscapeEnvironment(){
  const width=128,height=64,pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=y/(height-1),u=x/(width-1);
    const sky=Math.max(0,1-v*1.65);
    const sun=Math.exp(-((u-.18)**2+(v-.28)**2)*220);
    const i=(y*width+x)*4;
    pixels[i]=Math.min(255,Math.round(116+sky*71+sun*155));
    pixels[i+1]=Math.min(255,Math.round(132+sky*79+sun*118));
    pixels[i+2]=Math.min(255,Math.round(133+sky*106+sun*63));
    pixels[i+3]=255;
  }
  const texture=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.mapping=THREE.EquirectangularReflectionMapping;
  texture.needsUpdate=true;
  return texture;
}
