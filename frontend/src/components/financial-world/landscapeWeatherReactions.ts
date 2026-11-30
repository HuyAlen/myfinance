import type { LandscapeWeather } from "./financialLandscapeWeather";
import { LAKE_SURFACE } from "./landscapeWildlifePaths";

/** A fixed artistic reaction per categorical P5 weather. Never accept
 * amounts, ratios, device location, a forecast or past weather history. */
export const WEATHER_REACTIONS={
  neutral:{wind:1,windRate:1,wet:false,waterReflection:1,flightMotion:1},
  sunny:{wind:.68,windRate:.8,wet:false,waterReflection:1.28,flightMotion:1},
  cloudy:{wind:.85,windRate:.72,wet:false,waterReflection:.9,flightMotion:.85},
  rain:{wind:1.65,windRate:1.28,wet:true,waterReflection:1.12,flightMotion:.35},
} as const;
export function getLandscapeWeatherReaction(weather:LandscapeWeather){
  switch(weather){
    case "sunny":case "cloudy":case "rain":return WEATHER_REACTIONS[weather];
    default:return WEATHER_REACTIONS.neutral;
  }
}
export const RAIN_RING_SEGMENTS=12;
export function rainRippleCount(compact:boolean){return compact?4:8;}
export function makeRainRippleBuffer(compact:boolean){
  return new Float32Array(rainRippleCount(compact)*RAIN_RING_SEGMENTS*6);
}

/** One bounded line batch at the same lake surface as P10.3. The caller
 * owns the buffer. No random state, per-ring objects, or accumulated weather. */
export function writeRainRipples(buffer:Float32Array,seconds:number,ambient:boolean,visible:boolean){
  if(!visible){buffer.fill(0);return;}
  const stride=RAIN_RING_SEGMENTS*6,count=Math.floor(buffer.length/stride);
  const t=ambient&&Number.isFinite(seconds)?Math.max(0,seconds)%2:0;
  for(let i=0;i<count;i++){
    const theta=i*2.3999632297,offset=.44+(i%3)*.1;
    const cx=LAKE_SURFACE.x+Math.cos(theta)*LAKE_SURFACE.rx*offset;
    const cz=LAKE_SURFACE.z+Math.sin(theta)*LAKE_SURFACE.rz*offset;
    const phase=(i*.381966+t*.5)%1,radius=.035+phase*.095;
    for(let j=0;j<RAIN_RING_SEGMENTS;j++){
      const idx=i*stride+j*6,angle=j*2*Math.PI/RAIN_RING_SEGMENTS,next=(j+1)*2*Math.PI/RAIN_RING_SEGMENTS;
      buffer[idx]=cx+Math.cos(angle)*radius;buffer[idx+1]=LAKE_SURFACE.y+.013;buffer[idx+2]=cz+Math.sin(angle)*radius;
      buffer[idx+3]=cx+Math.cos(next)*radius;buffer[idx+4]=LAKE_SURFACE.y+.013;buffer[idx+5]=cz+Math.sin(next)*radius;
    }
  }
}
