// Anchor points are in scene units. Billboard dimensions use screen pixels.
export const HEIGHT = 26;
export const SIDE = HEIGHT + 2;
export const DURATION = 125;

export function readout(width:number, maxHp:number) {
  const digits = String(maxHp).length;
  const font = Math.min(18, width / (1.55 * digits + 1.65));
  const suffixStart = font * (.33 * digits + .22);
  return {font,suffixStart};
}

export function layout(left:number, top:number, width:number, zoom:number, offset:number, maxHp:number) {
  const screenWidth = width * zoom;
  const bottom = offset - 5;
  const {font,suffixStart} = readout(screenWidth,maxHp);
  return {
    left, right:left + width, center:left + width / 2, top, width, screenWidth,
    bottom, labelY:top + bottom / zoom, screenHeight:HEIGHT,
    font, suffixWidth:screenWidth/2 - suffixStart,
    suffixX:left + width * .75 + suffixStart / (2 * zoom)
  };
}

export function interpolate(from:number, to:number, elapsed:number) {
  const t = Math.min(1,Math.max(0,elapsed / DURATION));
  return t === 1 ? to : from + (to - from) * (1 - (1-t)**3);
}
