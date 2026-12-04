export type CalendarPopupRect={left:number;right:number;top:number;bottom:number};
export type CalendarPopupPlacement={
  left:number;top:number;width:number;maxHeight:number;
  placement:"bottom"|"top"|"overlap";arrowX:number;
};
const MARGIN=8;
const GAP=10;
const MAX_WIDTH=344;
const MAX_HEIGHT=420;
const PREFERRED_HEIGHT=300;
const MIN_SIDE_HEIGHT=150;
function clamp(value:number,min:number,max:number){return Math.min(max,Math.max(min,value));}

/** Geometry uses layout-viewport coordinates, including visual viewport offsets
 * and the scroll-owner's visible bounds. Top placement uses translateY(-100%)
 * so even short content stays attached to the date rather than floating away.
 * Very short screens may overlap the selected cell, with no misleading arrow.
 */
export function placeCalendarDayPopup(anchor:CalendarPopupRect,bounds:CalendarPopupRect):CalendarPopupPlacement|null{
  if(![anchor.left,anchor.right,anchor.top,anchor.bottom,bounds.left,bounds.right,bounds.top,bounds.bottom].every(Number.isFinite))return null;
  const visible={left:Math.max(anchor.left,bounds.left),right:Math.min(anchor.right,bounds.right),top:Math.max(anchor.top,bounds.top),bottom:Math.min(anchor.bottom,bounds.bottom)};
  if(visible.right<=visible.left||visible.bottom<=visible.top)return null;
  const availableWidth=bounds.right-bounds.left-MARGIN*2;
  const availableHeight=bounds.bottom-bounds.top-MARGIN*2;
  if(availableWidth<112||availableHeight<80)return null;
  const width=Math.min(MAX_WIDTH,Math.floor(availableWidth));
  const centerX=(visible.left+visible.right)/2;
  const left=clamp(centerX-width/2,bounds.left+MARGIN,bounds.right-MARGIN-width);
  const arrowX=clamp(centerX-left,14,width-14);
  const below=Math.max(0,bounds.bottom-MARGIN-visible.bottom-GAP);
  const above=Math.max(0,visible.top-GAP-bounds.top-MARGIN);
  const preferred=Math.min(PREFERRED_HEIGHT,availableHeight);
  if(Math.max(above,below)>=Math.min(MIN_SIDE_HEIGHT,availableHeight)){
    const placement=below>=preferred||below>=above?"bottom":"top";
    return {left,width,arrowX,placement,top:placement==="bottom"?visible.bottom+GAP:visible.top-GAP,
      maxHeight:Math.floor(Math.min(MAX_HEIGHT,placement==="bottom"?below:above))};
  }
  const maxHeight=Math.floor(Math.min(MAX_HEIGHT,availableHeight));
  const centerY=(visible.top+visible.bottom)/2;
  return {left,width,arrowX,placement:"overlap",maxHeight,top:clamp(centerY-maxHeight/2,bounds.top+MARGIN,bounds.bottom-MARGIN-maxHeight)};
}
