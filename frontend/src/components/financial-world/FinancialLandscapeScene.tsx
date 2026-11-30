import { useId } from "react";

type SceneProps = {
  flow: "positive" | "negative" | "neutral";
  budgetWarning: boolean;
};

function Pine({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="8" cy="4" rx="19" ry="6" fill="#163D3A" opacity=".13" />
      <path d="M-3 0V-20h6V0Z" fill="#91765C" />
      <path d="M0-60 23-15 0-3-23-15Z" fill="#68A68D" />
      <path d="M0-60 23-15 0-3Z" fill="#387F70" />
      <path d="M0-73 18-37 0-26-18-37Z" fill="#A2CEAA" />
      <path d="M0-73 18-37 0-26Z" fill="#55977B" />
    </g>
  );
}

function Mountain({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-115 8 0-188 119 8 7 66Z" fill="#7C9CB2" />
      <path d="M0-188 119 8 7 66Z" fill="#476B88" />
      <path d="M0-188 7 66-35 10Z" fill="#97B8C9" />
      <path d="M0-188-40-120-14-127 0-108 20-126 41-121Z" fill="#F3F8F6" />
      <path d="M0-188 41-121 20-126 0-108Z" fill="#D2E5E9" />
    </g>
  );
}

function House({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="4" cy="18" rx="56" ry="19" fill="#32574C" opacity=".12" />
      <path d="M-40-24 2-4 2 34-40 14Z" fill="#F3E3C9" />
      <path d="M2-4 49-28 49 12 2 34Z" fill="#C6AD8F" />
      <path d="M-48-25-20-62 10-51 8-1Z" fill="#B96554" />
      <path d="M-20-62 24-83 57-43 8-1 10-51Z" fill="#D99073" />
      <path d="M-28-5-14 2v14l-14-7Z" fill="#4D8198" />
      <path d="M14 7 29 0v19l-15 7Z" fill="#775F54" />
      <path d="M35-7 43-11v12l-8 4Z" fill="#7AA9BB" />
    </g>
  );
}

const markers = [
  [500, 91, "1"], [210, 226, "2"], [330, 327, "3"], [747, 205, "4"],
  [500, 425, "5"], [785, 371, "6"], [220, 397, "7"], [649, 135, "8"],
] as const;

/** One depth-shaded isometric landscape, not a collection of separate tiles.
 * Geometry is illustrative; only the river tint and budget beacon encode status.
 */
export default function FinancialLandscapeScene({ flow, budgetWarning }: SceneProps) {
  const id = useId();
  const river = flow === "negative" ? "#C88A69" : flow === "positive" ? "#66B9BD" : "#90ADC4";
  return (
    <svg viewBox="0 0 1000 520" aria-hidden="true" focusable="false" data-landscape-scene="true" className="block h-auto w-full">
      <defs>
        <linearGradient id={id + "-sky"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#D8EAF1" /><stop offset="1" stopColor="#F7F1DF" />
        </linearGradient>
        <linearGradient id={id + "-land"} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#E5E6B9" /><stop offset="1" stopColor="#9FC8AB" />
        </linearGradient>
        <linearGradient id={id + "-edge"} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#7EAD94" /><stop offset="1" stopColor="#497A75" />
        </linearGradient>
      </defs>
      <rect width="1000" height="520" rx="26" fill={`url(#${id}-sky)`} />
      <circle cx="814" cy="92" r="47" fill="#F9D89B" opacity=".88" />
      <path d="M90 200 214 113 335 169 438 86 577 180 738 114 928 205" fill="#B9CDD1" opacity=".6" />
      <ellipse cx="500" cy="456" rx="420" ry="48" fill="#4E7A80" opacity=".12" />
      <path d="M52 286 490 480 948 286 948 309 490 506 52 309Z" fill={`url(#${id}-edge)`} />
      <path d="M52 286 490 480 490 506 52 309Z" fill="#6B9B86" />
      <path d="M52 286 500 89 948 286 490 480Z" fill={`url(#${id}-land)`} stroke="#F0F5D6" strokeWidth="2" />
      <path d="M63 289 490 480 932 292" stroke="#CBE0B6" strokeWidth="5" fill="none" />
      <Mountain x={389} y={199} size={.74} />
      <Mountain x={582} y={204} size={.82} />
      <Mountain x={485} y={187} size={1} />
      <path d="M488 249 C395 228 340 210 274 227 C176 244 163 282 261 312 C325 332 400 297 438 303 C560 320 400 351 430 389 C456 418 528 412 528 464 L588 439 C600 391 523 382 501 365 C478 347 607 315 513 286 C476 274 462 264 488 249Z" fill={river} stroke="#E7F4EB" strokeWidth="4" />
      <path d="M245 252Q207 267 253 285M461 316Q504 321 483 339M470 392Q498 402 527 404" stroke="#F4FCF7" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".6" />
      <path d="M544 257 662 207 797 262 681 315Z" fill="#B1C999" stroke="#E5E7B5" strokeWidth="4" />
      {[0, 1, 2, 3].map((i) => <path key={i} d={`M${570+i*22} ${264+i*9} l118 -50`} stroke="#D9E3AC" strokeWidth="4" />)}
      {[[699,242,.68],[741,258,.7],[778,275,.65],[660,264,.72],[701,281,.75],[740,297,.7],[615,280,.65],[658,298,.72]].map(([x,y,scale], i) => <Pine key={i} x={x} y={y} scale={scale} />)}
      {[[278,344,.82],[315,367,1],[354,346,.8],[377,382,.88],[230,322,.62],[280,390,.7],[342,407,.72],[390,323,.57]].map(([x,y,scale], i) => <Pine key={i} x={x} y={y} scale={scale} />)}
      <path d="M180 337 244 365 301 341 295 328 240 352 186 328Z" fill="#856C54" />
      <path d="M180 329 244 357 301 333 301 322 244 346 180 318Z" fill="#D7B58C" stroke="#9A795D" strokeWidth="2" />
      {[0,1,2,3,4].map(i => <path key={i} d={`M${187+i*11} ${321+i*5}v11`} stroke="#F1D8AE" strokeWidth="3" />)}
      <path d="M642 357 746 311 853 357 748 408Z" fill="#DACDA6" stroke="#F3E8C6" strokeWidth="3" />
      <House x={739} y={347} />
      <path d="M649 134v-55" stroke="#526E78" strokeWidth="4" strokeLinecap="round" />
      <path d="M651 80 690 90 651 109Z" fill="#E4B36C" />
      {budgetWarning && <g><circle cx="815" cy="332" r="17" fill="#F5D2AB" /><circle cx="815" cy="332" r="9" fill="#A75342" /><path d="M815 327v6m0 3v1" stroke="white" strokeWidth="2" strokeLinecap="round" /></g>}
      {markers.map(([x,y,n]) => <g key={n}><circle cx={x} cy={y} r="15" fill="#F9FCFA" stroke="#517988" strokeWidth="2" /><text x={x} y={y+5} fill="#31576B" textAnchor="middle" fontSize="14" fontWeight="700">{n}</text></g>)}
    </svg>
  );
}
