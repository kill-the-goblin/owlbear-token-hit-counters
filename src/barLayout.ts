// All dimensions use the same map scale. One grid cell is 100 design units.
export const HEIGHT = 26;
const PLAYER_HEIGHT = 16;
export const SIDE = HEIGHT + 2;
export const DURATION = 125;

export function readout(width:number, maxHp:number, height:number) {
  const digits = String(maxHp).length;
  // Allow for the slash, nonbreaking space and right edge of the last digit.
  const suffixFont = .7 * Math.min(18 * height / HEIGHT, width / (1.55 * digits + 2));
  const available = width / 2 - (digits * .6 + .72) * suffixFont;
  const font = Math.min(20 * height / HEIGHT, available / (.33 * digits + .22));
  const suffixStart = font * (.33 * digits + .22);
  return {font,suffixFont,suffixStart};
}

export function layout(left:number, top:number, width:number, dpi:number, offset:number, maxHp:number, gm=true) {
  const unit = dpi / 100;
  const height = (gm ? HEIGHT : PLAYER_HEIGHT) * unit;
  const bottom = (offset - 5) * unit;
  const {font,suffixFont,suffixStart} = readout(width,maxHp,height);
  // The visible glyphs fit inside the track. Give the transparent, left-aligned
  // Owlbear label extra line width so its text engine never splits "/ 100".
  const suffixWidth = width / 2;
  const center = left + width / 2;
  return {
    left, right:left + width, center, top, width,
    bottom, labelY:top + bottom, height, side:SIDE * unit,
    font, suffixFont, suffixWidth, suffixX:center + suffixStart + suffixWidth / 2
  };
}

// Only the HTML controls need projection into integer CSS pixels.
export function project(g:ReturnType<typeof layout>, zoom:number) {
  const height = Math.round(g.height * zoom);
  const side = Math.round(g.side * zoom);
  const width = Math.round(g.width * zoom) + 2 * side;
  return {width,height,gap:side-height,bottom:g.bottom * zoom};
}

export function interpolate(from:number, to:number, elapsed:number) {
  const t = Math.min(1,Math.max(0,elapsed / DURATION));
  return t === 1 ? to : from + (to - from) * (1 - (1-t)**3);
}
