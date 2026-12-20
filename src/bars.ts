import OBR, {buildBillboard,buildLabel,type Billboard,type Label,type Item} from "@owlbear-rodeo/sdk";
import {HITS_KEY,ID,healthColor,readHealth,type Health} from "./hits";
import {layout,project,interpolate,translate,playerBarPosition,playerDrift} from "./barLayout";

const PIXELS = 208;
type Geometry = ReturnType<typeof layout>;
type Bar = {
  anchor:Item["position"]; checkTimer?:number; drift?:string;
  geometryKey:string; geometry:Geometry; gm:boolean;
  track:Billboard; fill:Billboard; controls:Billboard[]; labels:Label[];
  currentHp:number; from:number; shown:number; target:number; started:number;
};
const bars = new Map<string,Bar>();
const open = new Map<string,string>();
const pending = new Map<string,string>();
let positioning = false;
let painting = false;
let generation = 0;

export function clearBars() {
  generation++;
  bars.clear();
  pending.clear();
  void positionControls();
}

const controlId = (id:string) => ID + "/adjust/" + id;

// The popover provides only transparent click targets and the focused editor.
export async function positionControls() {
  if (positioning || (!open.size && !bars.size)) return;
  positioning = true;
  try {
    const active = [...bars].filter(([,b])=>b.gm);
    const [vw,vh,zoom,points] = active.length ? await Promise.all([
      OBR.viewport.getWidth(), OBR.viewport.getHeight(), OBR.viewport.getScale(),
      Promise.all(active.map(([,b])=>OBR.viewport.transformPoint({x:b.geometry.center,y:b.geometry.top})))
    ]) : [0,0,0,[]] as const;
    const wanted = new Set(active.map(([id])=>id));
    for (const id of pending.keys()) if (!wanted.has(id)) pending.delete(id);
    for (const id of open.keys()) if (!wanted.has(id)) {
      await OBR.popover.close(controlId(id));
      open.delete(id);
    }
    await Promise.all(active.map(async ([id,bar],index)=>{
      if (bars.get(id)!==bar) return;
      const {width,height,gap,bottom} = project(bar.geometry,zoom);
      const left = Math.round(points[index].x), top = Math.round(points[index].y+bottom);
      const fits = height>0 && left>=width/2 && left+width/2<=vw && top>=height && top<=vh;
      const key = fits ? [left,top,width,height,gap].join(":") : "";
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
        id:controlId(id),url:"/adjust.html?id="+encodeURIComponent(id)+"&gap="+gap,width,height,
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

function makeBar(token:Item,g:Geometry,h:Health,gm:boolean,dpi:number,geometryKey:string,old?:Bar):Bar {
  const fraction = h.hp/h.maxHp;
  const buttonScale = g.height/PIXELS;
  function sprite(name:string,x:number,level:number) {
    const button = level===2;
    const sx = button ? buttonScale : g.width/PIXELS;
    const sy = g.height/PIXELS;
    const offset = {x:button ? (name==="minus" ? g.side : g.height-g.side)/sx : 0,
      y:PIXELS*(1-g.bottom/g.height)};
    // Native position attachment follows previews before the move is committed.
    const builder = buildBillboard({width:PIXELS,height:PIXELS,mime:"image/svg+xml",url:asset(name)},
      {dpi,offset}).position({x,y:g.top}).scale({x:sx,y:sy})
      .attachedTo(token.id).disableAttachmentBehavior(["ROTATION","LOCKED","COPY","SCALE","VISIBLE"])
      .visible(true).locked(true).disableHit(true).layer("TEXT")
      .name("Token Health").metadata({[ID+"/counter"]:token.id})
      .disableAutoZIndex(true).zIndex(100+level);
    // Lock the billboard compensation to 1 so the map scales both axes.
    builder.minViewScale(1).maxViewScale(1);
    const prior = level === 0 ? old?.track : level === 1 ? old?.fill : old?.controls[name === "minus" ? 0 : 1];
    if (prior) builder.id(prior.id);
    return builder.build();
  }
  function number(text:string,x:number,width:number,size:number,align:"CENTER"|"LEFT") {
    const builder = buildLabel().plainText(text).width(width).height(g.height).padding(0)
      .fontFamily("Roboto").fontWeight(align==="CENTER" ? 800 : 400).fontSize(size).lineHeight(1)
      .textAlign(align).textAlignVertical("MIDDLE").fillColor("#ffffff")
      .strokeColor("#211d30").strokeWidth(g.height * .055).backgroundOpacity(0)
      .pointerWidth(0).pointerHeight(0).pointerDirection("DOWN")
      .position({x,y:g.labelY}).attachedTo(token.id)
      .disableAttachmentBehavior(["ROTATION","LOCKED","COPY","SCALE","VISIBLE"])
      .locked(true).disableHit(true).layer("TEXT").disableAutoZIndex(true).zIndex(103)
      .minViewScale(1).maxViewScale(1)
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
  const labels = gm ? [number(String(h.hp),g.center,g.width,g.font,"CENTER"),
    number("/\u00a0"+h.maxHp,g.suffixX,g.suffixWidth,g.suffixFont,"LEFT")] : [];
  return {anchor:{...token.position},geometryKey,geometry:g,gm,track,fill,controls,labels,
    currentHp:h.hp,shown:fraction,target:fraction,from:fraction,started:0};
}

function pieces(b:Bar) { return [b.track,b.fill,...b.controls,...b.labels]; }

// A player bar keeps its initial token origin and bounds until a resize or
// rotation. Calculate each position from that pair, never accumulated deltas.
async function placePlayerBars(targets:Map<string,Item["position"]>, parts:Item[]) {
  const moved = parts.filter(part=>{
    const p = targets.get(part.id);
    return p && Math.hypot(part.position.x-p.x,part.position.y-p.y)>.01;
  });
  if (!moved.length) return;
  await OBR.scene.local.updateItems(structuredClone(moved),items=>{
    for (const item of items) item.position = {...targets.get(item.id)!};
  },true);
}

// A remote drag can update the token before getItemBounds catches up. Let
// Owlbear translate attachments and move only our cached layout and hit targets.
function followToken(b:Bar, token:Item) {
  const dx = token.position.x - b.anchor.x, dy = token.position.y - b.anchor.y;
  if (!dx && !dy) return;
  b.anchor = {...token.position};
  b.geometry = translate(b.geometry,dx,dy);
  for (const part of pieces(b)) {
    part.position = {x:part.position.x+dx,y:part.position.y+dy};
  }
  clearTimeout(b.checkTimer);
  b.checkTimer = window.setTimeout(()=>{
    void checkAttachments(token.id,b).catch(e=>console.error("HP attachment",e));
  },120);
}

async function checkAttachments(id:string,b:Bar) {
  if (bars.get(id)!==b) return;
  const anchor = b.anchor;
  const expected = new Map(pieces(b).map(item=>[item.id,item.position]));
  const actual = await OBR.scene.local.getItems<Billboard|Label>([...expected.keys()]);
  if (bars.get(id)!==b || b.anchor!==anchor) return;
  // A drag may restore an older local snapshot. Only repair local display
  // properties. Never turn a stale label into a second HP transaction.
  const text = String(b.currentHp);
  const labelId = b.labels[0]?.id;
  await OBR.scene.local.updateItems(actual,items=>{
    for (const item of items) {
      const p = expected.get(item.id);
      if (p && Math.hypot(item.position.x-p.x,item.position.y-p.y)>.01) item.position = {...p};
      if (item.id===labelId && item.type==="LABEL" && item.text.plainText!==text) {
        item.text.plainText = text;
      }
    }
  });
}

// Coalesce animation frames and never queue stale intermediate widths behind a slow SDK call.
async function paint() {
  if (painting) return;
  painting = true;
  try {
    const now = performance.now();
    const changes = new Map<string,number>();
    const fills:Billboard[] = [];
    let scaleOnly = true;
    for (const b of bars.values()) {
      if (b.shown===b.target) continue;
      const value = interpolate(b.from,b.target,now-b.started);
      if (b.fill.visible!==(value>0) || value===b.target) scaleOnly = false;
      changes.set(b.fill.id,value*b.geometry.width/PIXELS);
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
    },scaleOnly);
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
  b.currentHp = h.hp;
  const text = String(h.hp), url = asset(healthColor(h).slice(1));
  const target = h.hp/h.maxHp;
  if (target!==b.target) {
    b.from = b.shown;
    b.started = performance.now();
    b.target = target;
    void paint();
  }
  // Text needs the normal update path. A transform-only update can leave the old label on screen.
  if (b.labels[0] && b.labels[0].text.plainText!==text) {
    await OBR.scene.local.updateItems([structuredClone(b.labels[0])],([label])=>{label.text.plainText=text;});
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
  let dpi = 0;
  for (const token of items) {
    if (token.layer!=="CHARACTER" || (!gm && !token.visible)) continue;
    const h = readHealth(token.metadata[HITS_KEY]);
    if (h?.mode!=="hp") continue;
    dpi ||= await OBR.scene.grid.getDpi();
    if (epoch!==generation) return;
    const key = JSON.stringify([gm,dpi,h.maxHp,h.offsetPx,token.scale,token.rotation,
      token.type==="IMAGE" && "image" in token && token.image, "grid" in token && token.grid]);
    const old = bars.get(token.id);
    wanted.add(token.id);
    if (old?.geometryKey===key) {
      if (gm) followToken(old,token);
      await updateHealth(old,h);
      continue;
    }
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    if (epoch!==generation) return;
    const g = layout(bounds.min.x,bounds.min.y,bounds.width,dpi,h.offsetPx,h.maxHp,gm);
    const next = makeBar(token,g,h,gm,dpi,key,old);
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
  for (const [id,bar] of bars) if (!wanted.has(id)) {
    // Stop scheduling fill frames while the SDK removes the bar.
    bar.shown = bar.target;
    await OBR.scene.local.deleteItems(pieces(bar).map(item=>item.id));
    bars.delete(id);
  }
  void positionControls();
}

// Remote updates sometimes arrive after the move event or without a final
// notification. Read both layers in batches and repair only real differences.
export async function verifyPlayerBars(stale:()=>boolean) {
  const players = [...bars].filter(([,b])=>!b.gm);
  if (!players.length) return;
  const [tokens,actual] = await Promise.all([
    OBR.scene.items.getItems(players.map(([id])=>id)),
    OBR.scene.local.getItems(players.flatMap(([,b])=>[b.track.id,b.fill.id]))
  ]);
  if (stale()) return;
  // A missed change can leave an aligned bar showing an old fraction. Ask the
  // normal scene reconciler to refresh it, including removed or hidden tokens.
  if (tokens.length!==players.length) return true;
  const positions = new Map(actual.map(part=>[part.id,part.position]));
  const targets = new Map<string,Item["position"]>();
  for (const token of tokens) {
    const b = bars.get(token.id);
    const h = readHealth(token.metadata[HITS_KEY]);
    if (!b || b.gm || !token.visible || h?.mode!=="hp" || b.target!==h.hp/h.maxHp) return true;
    const p = playerBarPosition(b.anchor,b.geometry,token.position);
    const track = positions.get(b.track.id), fill = positions.get(b.fill.id);
    const drift = track && fill && playerDrift(p,track,fill);
    // Require the same mismatch on two consecutive checks. A moving token,
    // track or fill restarts the wait, even without a scene change event.
    if (drift && drift===b.drift) {
      targets.set(b.track.id,p);
      targets.set(b.fill.id,p);
    }
    b.drift = drift;
  }
  await placePlayerBars(targets,actual);
}
