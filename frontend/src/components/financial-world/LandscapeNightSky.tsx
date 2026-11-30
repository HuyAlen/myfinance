/** Shared decorative sky glyphs for both renderers. No animation or assets. */
const stars=[[94,39],[149,83],[224,31],[304,51],[365,18],[431,36],[522,24],[581,82],[655,28],[805,38],[879,62],[939,29]] as const;
export default function LandscapeNightSky({moonOpacity,starOpacity}:{moonOpacity:number;starOpacity:number}){
  return <g data-landscape-night-sky="true" pointerEvents="none">
    <g opacity={starOpacity} fill="#f5f3df">
      {stars.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i%4===0?2:1.25}/>)}
    </g>
    <g opacity={moonOpacity}>
      <circle cx="719" cy="77" r="55" fill="#c1d8f4" opacity=".09"/>
      <path d="M737 43a39 39 0 1 0 18 61 35 35 0 0 1-18-61Z" fill="#f2eed5"/>
    </g>
  </g>;
}
