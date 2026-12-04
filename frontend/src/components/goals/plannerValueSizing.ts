/** Conservative glyph-width estimate for Vietnamese full-value strings. */
export function plannerValueFontSize(value:string,compact=false):string {
  // Use actual inline container width rather than viewport width: nested cards
  // and sidebars make the latter an unreliable fit calculation.
  const estimatedEm=Array.from(value).reduce((sum,char)=>sum+(/[.,\s]/u.test(char)?0.4:/[0-9]/u.test(char)?0.72:0.82),0);
  const fit=Math.min(100,100/Math.max(1,estimatedEm));
  const max=compact?"0.875rem":"1.25rem";
  return `clamp(0.6875rem, ${fit.toFixed(2)}cqi, ${max})`;
}
