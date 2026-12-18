// Coordinates are screen pixels relative to the token's top center.
// Only a resize in scene units changes the width, never camera zoom.
export const HEIGHT = 26;
export const SIDE = 28;
export function barWidth(sceneWidth: number, dpi: number) {
  return Math.max(58, Math.round(100 * sceneWidth / dpi));
}

export function layout(width: number, hp: number, maxHp: number, color: string, gm: boolean, selected: boolean) {
  const fill = width * hp / maxHp;
  const parts = [{asset:"track", left:-width/2, width, height:HEIGHT, z:0}];
  if (hp > 0) parts.push({asset:color.slice(1), left:-width/2, width:fill, height:HEIGHT, z:1});
  if (!gm) return parts;

  const current = String(hp);
  const maximum = "/" + maxHp;
  const step = Math.min(11, (width - 8) / (current.length + 1.4 * maximum.length));
  function digits(text:string, start:number, advance:number) {
    Array.from(text).forEach((c,i) => parts.push({
      asset:c === "/" ? "slash" : c,
      left:start + i * advance, width:advance, height:advance * 2, z:2
    }));
  }
  const half = current.length * step / 2;
  digits(current, -half, step);
  digits(maximum, half + 2, step * .7);
  if (selected) {
    parts.push({asset:"minus",left:-width/2-SIDE,width:HEIGHT,height:HEIGHT,z:2},
      {asset:"plus",left:width/2+2,width:HEIGHT,height:HEIGHT,z:2});
  }
  return parts;
}
