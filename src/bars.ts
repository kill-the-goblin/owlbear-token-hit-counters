import OBR, {buildLabel,type Item,type Vector2} from "@owlbear-rodeo/sdk";
import {HITS_KEY,ID,healthColor,readHealth,type Health} from "./hits";

const POPOVER = ID + "/adjust";
type Bar = { key:string; ids:string[]; point:Vector2; width:number };
const bars = new Map<string,Bar>();
let openKey = "";
let selected: string | undefined;
let updating = false;
let dirty = false;
export let barScale = 0;

export function selectBar(selection?:string[]) {
  selected = selection?.length === 1 ? selection[0] : undefined;
  void positionControls();
}

export function clearBars() {
  bars.clear();
  barScale = 0;
  void positionControls();
}

// The viewport has no pan callback. Only poll screen coordinates for one selected HP token.
export async function positionControls() {
  dirty = true;
  if (updating) return;
  updating = true;
  try {
    while (dirty) {
      dirty = false;
      const id = selected;
      const bar = id && bars.get(id);
      if (!bar) {
        if (openKey) await OBR.popover.close(POPOVER);
        openKey = "";
        continue;
      }
      const {x,y} = await OBR.viewport.transformPoint(bar.point);
      if (selected !== id || bars.get(id) !== bar) continue;
      const left = Math.round(x), top = Math.round(y);
      const width = Math.max(58,Math.round(bar.width))+56;
      const key = [id,left,top,width].join(":");
      if (openKey === key) continue;
      if (openKey) await OBR.popover.close(POPOVER);
      openKey = "";
      await OBR.popover.open({
        id:POPOVER,url:"/adjust.html?id="+encodeURIComponent(id),width,height:28,
        anchorReference:"POSITION",anchorPosition:{left,top},
        anchorOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},
        transformOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},
        hidePaper:true,disableClickAway:true,marginThreshold:0
      });
      openKey = key;
    }
  } catch(e) { console.error("HP controls",e); }
  finally { updating = false; }
}

function labels(token:Item,h:Health,point:Vector2,width:number,scale:number,gm:boolean) {
  const height = gm ? 26 : 16;
  function part(dx:number,w:number,bg:string,text="",size=12) {
    return buildLabel().plainText(text || " ").width(w).height(height).padding(0)
      .fontFamily("Roboto").fontWeight(800).fontSize(size).lineHeight(1)
      .textAlign("CENTER").textAlignVertical("MIDDLE")
      .fillColor("#ffffff").strokeColor("#151422").strokeWidth(text ? 2 : 0)
      .backgroundColor(bg || "#000000").backgroundOpacity(bg ? 1 : 0).cornerRadius(3)
      .pointerWidth(0).pointerHeight(0).pointerDirection("DOWN")
      .position({x:point.x+dx/scale,y:point.y}).minViewScale(1).maxViewScale(1)
      .attachedTo(token.id).disableAttachmentBehavior(gm ? ["ROTATION","LOCKED","COPY","SCALE","VISIBLE"] :
        ["ROTATION","LOCKED","COPY","SCALE"])
      .visible(gm || token.visible).locked(true).disableHit(true).layer("TEXT")
      .name("Token Health").metadata({[ID+"/counter"]:token.id})
      .disableAutoZIndex(true).zIndex(text ? 103 : dx === 0 && bg === "#242236" ? 100 : 101).build();
  }
  const fill = width*h.hp/h.maxHp;
  const pieces = [part(0,width,"#242236")];
  if (fill > 0) pieces.push(part((fill-width)/2,fill,healthColor(h)));
  if (gm) {
    const font = Math.min(18,width/(String(h.hp).length*.65 + (String(h.maxHp).length+1)*.85 + .7));
    const start = font*(String(h.hp).length*.32+.30);
    const suffixWidth = width/2-start;
    pieces.push(part(0,width,"",String(h.hp),font));
    const suffix = part(start+suffixWidth/2,suffixWidth,"","/"+h.maxHp,font*.7);
    suffix.text.style.textAlign = "LEFT";
    pieces.push(suffix);
  }
  return pieces;
}

export async function reconcileBars(items:Item[],gm:boolean) {
  const wanted = new Set<string>();
  const scale = await OBR.viewport.getScale();
  for (const token of items) {
    if (token.layer !== "CHARACTER" || (!gm && !token.visible)) continue;
    const h = readHealth(token.metadata[HITS_KEY]);
    if (h?.mode !== "hp") continue;
    wanted.add(token.id);
    const key = JSON.stringify([gm,scale,h,token.position,token.scale,token.rotation,token.lastModified]);
    const old = bars.get(token.id);
    if (old?.key === key) continue;
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    const point = {x:bounds.min.x+bounds.width/2,y:bounds.min.y+(h.offsetPx-5)/scale};
    const width = bounds.width*scale;
    if (!width) continue;
    const parts = labels(token,h,point,width,scale,gm);
    if (old && old.ids.length === parts.length) {
      await OBR.scene.local.updateItems(old.ids, locals => {
        for (const local of locals) {
          const next = parts[old.ids.indexOf(local.id)];
          Object.assign(local,{position:next.position,text:next.text,style:next.style});
        }
      });
      bars.set(token.id,{key,point,width,ids:old.ids});
    } else {
      if (old) await OBR.scene.local.deleteItems(old.ids);
      await OBR.scene.local.addItems(parts);
      bars.set(token.id,{key,point,width,ids:parts.map(p=>p.id)});
    }
  }
  for (const [id,bar] of bars) if (!wanted.has(id)) {
    await OBR.scene.local.deleteItems(bar.ids);
    bars.delete(id);
  }
  barScale = bars.size ? scale : 0;
  await positionControls();
}
