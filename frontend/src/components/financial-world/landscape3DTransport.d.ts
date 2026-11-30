import type { VehiclePose } from "./landscapeVehiclePaths";
type Point = {x:number;y:number;z:number};
type Curve = {getLength():number;getPointAt(t:number):Point;getTangentAt(t:number):Point};
export type TransportSnapshot = {
  carCount:number;boatCount:number;batches:number;roadTriangles:number;vehicleTriangles:number;
  visible:boolean;economy:boolean;moving:boolean;travel:number;wakeVisible:boolean;
  boxes:number[];wheels:number[];hull:number[];
  headlightsVisible:boolean;headlightStrength:number;headlightCount:number;headlightTriangles:number;
};
export function makeLandscapeRiverCurve():Curve;
export function makeBoatRoute(river:Curve):Curve;
export function sampleBoatPose(route:Curve,seconds:number):VehiclePose;
export function makeLandscapeTransport(parent:unknown,river:Curve,options?:{compact?:boolean}):{
  animate(seconds:number,ambient:boolean):void;
  setTier(tier:"desktop"|"compact"|"economy"):void;
  setEnabled(enabled:boolean):boolean;
  setNightlight(strength:number):void;
  setWetRoad(wet:boolean):void;
  roadReactionSnapshot():{roughness:number;reflection:number;color:string};
  snapshot():TransportSnapshot;
  dispose():void;
};
