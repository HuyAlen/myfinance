import type { WildlifeKind } from "./landscapeWildlifePaths";
export type WildlifeSnapshot = {
  counts:Record<WildlifeKind,number>;batches:number;triangles:number;bodyCount:number;wingCount:number;
  visible:boolean;economy:boolean;moving:boolean;travel:number;bodies:number[];wings:number[];
};
export function makeLandscapeWildlife(parent:unknown,options?:{compact?:boolean}):{
  animate(seconds:number,ambient:boolean):void;
  setTier(tier:"desktop"|"compact"|"economy"):void;
  setFlightMotion(strength:number):void;
  setEnabled(enabled:boolean):boolean;
  snapshot():WildlifeSnapshot;
  dispose():void;
};
