export type CitizenSnapshot = { count:number; batches:number; triangles:number; visible:boolean; economy:boolean; walking:boolean; matrices:number[]; heads:number[] };
export type LandscapeCitizens = {
  animate(seconds:number,ambient:boolean):void;
  setTier(tier:"desktop"|"compact"|"economy"):void;
  setEnabled(enabled:boolean):boolean;
  setRainGear(enabled:boolean):void;
  rainGearSnapshot():{visible:boolean;count:number;triangles:number;matrices:number[]};
  snapshot():CitizenSnapshot;
  dispose():void;
};
/** Parent is a Three.js Group or Scene. The JS implementation owns all GPU objects. */
export function makeLandscapeCitizens(parent:unknown,options?:{compact?:boolean}):LandscapeCitizens;
