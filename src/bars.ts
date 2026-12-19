import OBR, {buildBillboard,buildLabel,type Billboard,type Label,type Item} from "@owlbear-rodeo/sdk";
import {HITS_KEY,ID,healthColor,readHealth,type Health} from "./hits";
import {HEIGHT,SIDE,layout,interpolate} from "./barLayout";

const PIXELS = 208;
type Geometry = ReturnType<typeof layout>;
type Bar = {
  geometryKey:string; geometry:Geometry; zoom:number; gm:boolean;
  track:Billboard; fill:Billboard; controls:Billboard[]; labels:Label[];
  from:number; shown:number; target:number; started:number;
};
const bars = new Map<string,Bar>();
const open = new Map<string,string>();
const pending = new Map<string,string>();
let positioning = false;
let painting = false;
let generation = 0;
export let barScale = 0;

export function clearBars() {
  generation++;
  bars.clear();
  barScale = 0;
  pending.clear();
  void positionControls();
}

const controlId = (id:string) => ID + "/adjust/" + id;

// The GM control surface stays mounted through HP edits. During camera motion
// fall back to the attached bar until the new position is stable.
export async function positionControls() {
  if (positioning || (!open.size && !bars.size)) return;
  positioning = true;
  try {
    const active = [...bars].filter(([,b])=>b.gm);
    const [vw,vh,points] = active.length ? await Promise.all([
      OBR.viewport.getWidth(), OBR.viewport.getHeight(),
      Promise.all(active.map(([,b])=>OBR.viewport.transformPoint({x:b.geometry.center,y:b.geometry.top})))
    ]) : [0,0,[]] as const;
    const wanted = new Set(active.map(([id])=>id));
    for (const id of pending.keys()) if (!wanted.has(id)) pending.delete(id);
    for (const id of open.keys()) if (!wanted.has(id)) {
      await OBR.popover.close(controlId(id));
      open.delete(id);
    }
    await Promise.all(active.map(async ([id,bar],index)=>{
      if (bars.get(id)!==bar) return;
      const g = bar.geometry;
      const left = Math.round(points[index].x), top = Math.round(points[index].y+g.bottom);
      const width = Math.round(g.screenWidth)+2*SIDE;
      const fits = left>=width/2 && left+width/2<=vw && top>=HEIGHT && top<=vh;
      const key = fits ? [left,top,width].join(":") : "";
      if (key && open.get(id)===key) return;
      const moving = pending.has(id) || open.has(id);
      const stable = pending.get(id)===key;
      pending.set(id,key);
      if (open.has(id)) {
        await OBR.popover.close(controlId(id));
        open.delete(id);
      }
      if (!fits || (moving && !stable) || bars.get(id)!==bar) return;
      await OBR.popover.open({
        id:controlId(id),url:"/adjust.html?id="+encodeURIComponent(id),width,height:HEIGHT,
        anchorReference:"POSITION",anchorPosition:{left,top},
        anchorOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},
        transformOrigin:{horizontal:"CENTER",vertical:"BOTTOM"},
        hidePaper:true,disableClickAway:true,marginThreshold:0
      });
      open.set(id,key);
    }));
  } catch(e) { console.error("HP controls",e); }
  finally { positioning = false; }
}

function asset(name:string) {
  return new URL("/health/"+name+".svg",location.origin).href;
}

function makeBar(token:Item,g:Geometry,h:Health,gm:boolean,dpi:number,zoom:number,geometryKey:string,old?:Bar):Bar {
  const fraction = h.hp/h.maxHp;
  const buttonScale = HEIGHT/PIXELS;
  function sprite(name:string,x:number,level:number) {
    const button = level===2;
    const sx = button ? buttonScale : g.screenWidth/PIXELS;
    const sy = g.screenHeight/PIXELS;
    const offset = {x:button ? (name==="minus" ? SIDE : -2)/sx : 0,
      y:PIXELS*(1-g.bottom/HEIGHT)};
    const builder = buildBillboard({width:PIXELS,height:PIXELS,mime:"image/svg+xml",url:asset(name)},
      {dpi,offset}).position({x,y:g.top}).scale({x:sx,y:sy})
      .attachedTo(token.id).disableAttachmentBehavior(["ROTATION","LOCKED","COPY","SCALE","VISIBLE"])
      .visible(true).locked(true).disableHit(true).layer("TEXT")
      .name("Token Health").metadata({[ID+"/counter"]:token.id})
      .disableAutoZIndex(true).zIndex(100+level);
    // Native screen scaling keeps both layers 26 px tall between zoom events.
    const prior = level === 0 ? old?.track : level === 1 ? old?.fill : old?.controls[name === "minus" ? 0 : 1];
    if (prior) builder.id(prior.id);
    return builder.build();
  }
  function number(text:string,x:number,width:number,size:number,align:"CENTER"|"LEFT") {
    const builder = buildLabel().plainText(text).width(width).height(HEIGHT).padding(0)
      .fontFamily("Roboto").fontWeight(align==="CENTER" ? 800 : 400).fontSize(size).lineHeight(1)
      .textAlign(align).textAlignVertical("MIDDLE").fillColor("#ffffff")
      .strokeColor("#211d30").strokeWidth(1.5).backgroundOpacity(0)
      .pointerWidth(0).pointerHeight(0).pointerDirection("DOWN")
      .position({x,y:g.labelY}).attachedTo(token.id)
      .disableAttachmentBehavior(["ROTATION","LOCKED","COPY","SCALE","VISIBLE"])
      .locked(true).disableHit(true).layer("TEXT").disableAutoZIndex(true).zIndex(103)
      .name("Token HP").metadata({[ID+"/counter"]:token.id});
    const prior = old?.labels[align === "CENTER" ? 0 : 1];
    if (prior) builder.id(prior.id);
    return builder.build();
  }
  const track = sprite("track",g.left,0);
  const fill = sprite(healthColor(h).slice(1),g.left,1);
  fill.scale.x *= fraction || 1;
  fill.visible = fraction>0;
  const controls = gm ? [sprite("minus",g.left,2),sprite("plus",g.right,2)] : [];
  const labels = gm ? [number(String(h.hp),g.center,g.screenWidth,g.font,"CENTER"),
    number("/\u00a0"+h.maxHp,g.suffixX,g.suffixWidth,g.font*.7,"LEFT")] : [];
  return {geometryKey,geometry:g,gm,zoom,track,fill,controls,labels,
    shown:fraction,target:fraction,from:fraction,started:0};
}

function pieces(b:Bar) { return [b.track,b.fill,...b.controls,...b.labels]; }

// Coalesce animation frames and never queue stale intermediate widths behind a slow SDK call.
async function paint() {
  if (painting) return;
  painting = true;
  try {
    const now = performance.now();
    const changes = new Map<string,number>();
    const fills:Billboard[] = [];
    for (const b of bars.values()) {
      if (b.shown===b.target) continue;
      const value = interpolate(b.from,b.target,now-b.started);
      changes.set(b.fill.id,value*b.geometry.screenWidth/PIXELS);
      fills.push(b.fill);
      b.shown = value;
    }
    if (!fills.length) return;
    await OBR.scene.local.updateItems(structuredClone(fills),items=>{
      for (const item of items) {
        const width = changes.get(item.id)!;
        item.visible = width>0;
        if (width>0) item.scale.x = width;
      }
    },true);
    for (const fill of fills) {
      const width = changes.get(fill.id)!;
      fill.visible = width>0;
      if (width>0) fill.scale.x = width;
    }
  } catch(e) { console.error("HP fill",e); }
  finally {
    if ([...bars.values()].some(b=>b.shown!==b.target)) {
      window.setTimeout(()=>{ painting = false; void paint(); },16);
    } else painting = false;
  }
}

async function updateHealth(b:Bar,h:Health) {
  const text = String(h.hp), url = asset(healthColor(h).slice(1));
  const target = h.hp/h.maxHp;
  if (target!==b.target) {
    b.from = b.shown;
    b.started = performance.now();
    b.target = target;
    void paint();
  }
  // Change the current label in place. The max, track and buttons never need a redraw here.
  if (b.labels[0] && b.labels[0].text.plainText!==text) {
    await OBR.scene.local.updateItems([structuredClone(b.labels[0])],([label])=>{label.text.plainText=text;},true);
    b.labels[0].text.plainText = text;
  }
  if (b.fill.image.url!==url) {
    await OBR.scene.local.updateItems([structuredClone(b.fill)],([fill])=>{fill.image.url=url;});
    b.fill.image.url = url;
  }
}

export async function reconcileBars(items:Item[],gm:boolean) {
  const epoch = generation;
  const wanted = new Set<string>();
  const resizing:Bar[] = [];
  let dpi = 0, zoom = 0;
  for (const token of items) {
    if (token.layer!=="CHARACTER" || (!gm && !token.visible)) continue;
    const h = readHealth(token.metadata[HITS_KEY]);
    if (h?.mode!=="hp") continue;
    if (!dpi) [dpi,zoom] = await Promise.all([OBR.scene.grid.getDpi(),OBR.viewport.getScale()]);
    if (epoch!==generation) return;
    const key = JSON.stringify([gm,dpi,h.maxHp,h.offsetPx,token.position,token.scale,token.rotation,
      token.type==="IMAGE" && "image" in token && token.image, "grid" in token && token.grid]);
    const old = bars.get(token.id);
    wanted.add(token.id);
    if (old?.geometryKey===key && old.zoom===zoom) {
      await updateHealth(old,h);
      continue;
    }
    const bounds = old?.geometryKey===key ? {min:{x:old.geometry.left,y:old.geometry.top},width:old.geometry.width}
      : await OBR.scene.items.getItemBounds([token.id]);
    if (epoch!==generation) return;
    const g = layout(bounds.min.x,bounds.min.y,bounds.width,zoom,h.offsetPx,h.maxHp);
    if (old?.geometryKey===key && old.target===h.hp/h.maxHp) {
      // On zoom only the horizontal scale and text layout change. Preserve any
      // animation in progress and batch all token widths into a single SDK call.
      resizing.push(old);
      old.geometry = g;
      old.zoom = zoom;
      continue;
    }
    const next = makeBar(token,g,h,gm,dpi,zoom,key,old);
    const parts = pieces(next);
    if (old) {
      const previous = pieces(old);
      await OBR.scene.local.updateItems(structuredClone(previous),locals=>{
        locals.forEach((item,i)=>{
          const replacement = structuredClone(parts[i]);
          item.position = replacement.position;
          item.scale = replacement.scale;
          if (item.type==="BILLBOARD" && replacement.type==="BILLBOARD") {
            item.grid = replacement.grid;
            item.visible = replacement.visible;
            if (item.image.url!==replacement.image.url) item.image = replacement.image;
          } else if (item.type==="LABEL" && replacement.type==="LABEL") item.text = replacement.text;
        });
      });
    } else await OBR.scene.local.addItems(parts);
    if (epoch!==generation) return;
    bars.set(token.id,next);
  }
  if (resizing.length) {
    const before = structuredClone(resizing.flatMap(b=>[b.track,b.fill,...b.labels]));
    for (const b of resizing) {
      const g = b.geometry;
      b.track.scale.x = g.screenWidth/PIXELS;
      b.fill.scale.x = b.track.scale.x * (b.shown || 1);
      b.labels.forEach((label,i)=>{
        label.position = {x:i ? g.suffixX : g.center,y:g.labelY};
        label.text.width = i ? g.suffixWidth : g.screenWidth;
        label.text.style.fontSize = i ? g.font*.7 : g.font;
      });
    }
    const after = resizing.flatMap(b=>[b.track,b.fill,...b.labels]);
    await OBR.scene.local.updateItems(before,locals=>{
      locals.forEach((item,i)=>{
        const next = after[i];
        if (item.type==="BILLBOARD") item.scale.x = next.scale.x;
        else if (item.type==="LABEL" && next.type==="LABEL") {
          item.position = {...next.position};
          item.text.width = next.text.width;
          item.text.style.fontSize = next.text.style.fontSize;
        }
      });
    },true);
  }
  for (const [id,bar] of bars) if (!wanted.has(id)) {
    await OBR.scene.local.deleteItems(pieces(bar).map(item=>item.id));
    bars.delete(id);
  }
  barScale = zoom;
  void positionControls();
}
