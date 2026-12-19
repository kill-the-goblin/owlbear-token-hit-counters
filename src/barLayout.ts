// The track is in scene units. Buttons, text and vertical clearance use CSS pixels.
export const HEIGHT = 26;
export const SIDE = HEIGHT + 2;
export const DURATION = 125;

export function layout(left:number, top:number, width:number, zoom:number, offset:number, maxHp:number) {
  const screenWidth = width * zoom;
  const bottom = offset - 5;
  const digits = String(maxHp).length;
  // Reserve the same room at 10/10 and 9/10 so the suffix stays put.
  const font = Math.min(18, screenWidth / (1.55 * digits + 1.5));
  const suffixStart = font * (.33 * digits + .12);
  return {
    left, right:left + width, center:left + width / 2, top, width, screenWidth,
    bottom, labelY:top + bottom / zoom, sceneHeight:HEIGHT / zoom,
    font, suffixWidth:screenWidth/2 - suffixStart,
    suffixX:left + width * .75 + suffixStart / (2 * zoom)
  };
}

export function interpolate(from:number, to:number, elapsed:number) {
  const t = Math.min(1,Math.max(0,elapsed / DURATION));
  return t === 1 ? to : from + (to - from) * (1 - (1-t)**3);
}
