import OBR, {buildBillboard, type Billboard, type Item, type Vector2} from "@owlbear-rodeo/sdk";
import {HITS_KEY, ID, healthColor, readHealth} from "./hits";
import {barWidth, HEIGHT, layout, SIDE} from "./barLayout";

const POPOVER = ID + "/adjust";
const PIXELS = 208;
type Bar = {key:string; ids:string[]; point:Vector2; width:number; bottom:number; interactive:boolean};
const bars = new Map<string,Bar>();
let selected: string | undefined;
let openKey = "";
let updating = false;

export function selectBar(selection?:string[]) {
  selected = selection?.length === 1 ? selection[0] : undefined;
}

export function clearBars() {
  bars.clear();
  void positionControls();
}

// Only the invisible input targets use a popover. All visible parts, including
// the two buttons, move with the attached token in Owlbear's own render loop.
export async function positionControls() {
  if (updating) return;
  updating = true;
  try {
    const id = selected;
    const bar = id ? bars.get(id) : undefined;
    if (!bar?.interactive || !id) {
      if (openKey) await OBR.popover.close(POPOVER);
      openKey = "";
      return;
    }
    const [point,vw,vh] = await Promise.all([
      OBR.viewport.transformPoint(bar.point), OBR.viewport.getWidth(), OBR.viewport.getHeight()
    ]);
    if (selected !== id || bars.get(id) !== bar) return;
    const left = Math.round(point.x), top = Math.round(point.y + bar.bottom);
    const width = bar.width + 2 * SIDE;
    // Owlbear clamps popovers to screen edges. Never leave an invisible control
    // over unrelated tokens when the tracked token has gone offscreen.
    const fits = left >= width/2 && left + width/2 <= vw && top >= HEIGHT && top <= vh;
    const key = fits ? [id,left,top,width].join(":") : "";
    if (key === openKey) return;
    if (openKey) await OBR.popover.close(POPOVER);
    openKey = "";
    if (!fits || selected !== id || bars.get(id) !== bar) return;
    await OBR.popover.open({
      id:POPOVER,url:"/adjust.html?id="+encodeURIComponent(id),width,height:HEIGHT,
      anchorReference:"POSITION",anchorPosition:{left,top},
      anchorOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},
      transformOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},
      hidePaper:true,disableClickAway:true,marginThreshold:0
    });
    openKey = key;
  } catch(e) { console.error("HP controls",e); }
  finally { updating = false; }
}

export async function reconcileBars(items:Item[],gm:boolean) {
  const wanted = new Set<string>();
  let dpi = 0;
  for (const token of items) {
    if (token.layer !== "CHARACTER" || (!gm && !token.visible)) continue;
    const h = readHealth(token.metadata[HITS_KEY]);
    if (h?.mode !== "hp") continue;
    wanted.add(token.id);
    dpi ||= await OBR.scene.grid.getDpi();
    const interactive = gm && selected === token.id;
    const key = JSON.stringify([gm,interactive,dpi,h,token.position,token.scale,token.rotation,token.lastModified]);
    const old = bars.get(token.id);
    if (old?.key === key) continue;
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    const point = {x:bounds.min.x+bounds.width/2,y:bounds.min.y};
    const width = barWidth(bounds.width,dpi);
    const bottom = h.offsetPx - 5;
    const parts = layout(width,h.hp,h.maxHp,healthColor(h),gm,interactive).map(part => {
      const sx = part.width / PIXELS, sy = part.height / PIXELS;
      const offset = {x:-part.left/sx,y:((HEIGHT+part.height)/2-bottom)/sy};
      return buildBillboard(
        {width:PIXELS,height:PIXELS,mime:"image/svg+xml",url:new URL("/health/"+part.asset+".svg",location.origin).href},
        {dpi,offset}
      ).position(point).scale({x:sx,y:sy}).minViewScale(1).maxViewScale(1)
        .attachedTo(token.id).disableAttachmentBehavior(gm ? ["ROTATION","LOCKED","COPY","SCALE","VISIBLE"] :
          ["ROTATION","LOCKED","COPY","SCALE"])
        .visible(gm || token.visible).locked(true).disableHit(true).layer("TEXT")
        .name("Token Health").metadata({[ID+"/counter"]:token.id})
        .disableAutoZIndex(true).zIndex(100 + part.z).build();
    });
    // Keep the track and fill in place across selection and digit-count changes.
    const ids = old?.ids.slice(0,parts.length) ?? [];
    if (ids.length) {
      await OBR.scene.local.updateItems(ids, locals => {
        for (const local of locals) {
          const next = parts[ids.indexOf(local.id)];
          const current = local as Billboard;
          if (current.image.url !== next.image.url) current.image.url = next.image.url;
          current.grid = next.grid;
          current.scale = next.scale;
          current.position = point;
          current.zIndex = next.zIndex;
        }
      });
    }
    if (old && old.ids.length > parts.length) await OBR.scene.local.deleteItems(old.ids.slice(parts.length));
    const extra = parts.slice(ids.length);
    if (extra.length) await OBR.scene.local.addItems(extra);
    ids.push(...extra.map(p=>p.id));
    bars.set(token.id,{key,point,width,bottom,ids,interactive});
  }
  for (const [id,bar] of bars) if (!wanted.has(id)) {
    await OBR.scene.local.deleteItems(bar.ids);
    bars.delete(id);
  }
  await positionControls();
}
