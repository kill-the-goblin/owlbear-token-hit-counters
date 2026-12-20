import OBR,{type Item} from "@owlbear-rodeo/sdk";
import {HITS_KEY,HP_REFRESH,hpInput,applyHp,encodeHealth,readHealth} from "./hits";
const params = new URLSearchParams(location.search);
const id = params.get("id")!;
document.body.style.gap = Number(params.get("gap")) + "px";
const field = document.querySelector("input")!;
let queue = Promise.resolve();
let current = "";
let anchor:Item["position"] | undefined;
let timer = 0;

function change(value:string, typed=false) {
  queue = queue.then(async () => {
    if (await OBR.player.getRole() !== "GM") return;
    let expected:number | undefined;
    await OBR.scene.items.updateItems([id],items => {
      for (const item of items) {
        if (item.layer !== "CHARACTER") continue;
        const h = readHealth(item.metadata[HITS_KEY]);
        if (h?.mode !== "hp") continue;
        const next = applyHp(h,value);
        expected = next?.hp;
        if (next && next.hp !== h.hp) item.metadata[HITS_KEY] = encodeHealth(next);
      }
    });
    // Button repeats normally receive their echo before the request finishes.
    // Verify any missing echo using the same read-back path as typed edits.
    if (!typed && expected!==undefined && String(expected)===current) return;
    // A scene notification can be delayed or missing. Read back the saved value
    // without replaying a relative adjustment, which would apply damage twice.
    const saved = await OBR.scene.items.getItems([id]);
    const h = readHealth(saved.find(item=>item.id===id)?.metadata[HITS_KEY]);
    const missed = h && String(h.hp)!==current;
    render(saved);
    if (!h || h.hp!==expected) {
      void OBR.notification.show("HP changed or could not be confirmed. Check the token.","WARNING");
    }
    if (missed) {
      void OBR.broadcast.sendMessage(HP_REFRESH,id,{destination:"LOCAL"}).catch(console.error);
    }
  }).catch(() => {stop(); void OBR.notification.show("Could not update HP.","ERROR");});
}

function stop() { clearTimeout(timer); }

function render(items:Item[]) {
  const token = items.find(i=>i.id===id);
  const h = readHealth(token?.metadata[HITS_KEY]);
  document.body.hidden = h?.mode !== "hp";
  if (!token || h?.mode !== "hp") {stop();return;}
  const moved = anchor && (token.position.x!==anchor.x || token.position.y!==anchor.y);
  anchor = token.position;
  if (moved) stop();
  // Only the focused editor paints over the native, token-attached readout.
  current = String(h.hp);
  if (document.activeElement !== field) field.value = current;
}

document.querySelectorAll("button").forEach((button,index)=>{
  const step = () => change(index ? "+1" : "-1");
  button.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    stop();
    field.blur();
    button.setPointerCapture(e.pointerId);
    step();
    timer = window.setTimeout(()=> {step();timer = window.setInterval(step,125);},430);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = stop;
  button.onclick = e => { if (!e.detail) step(); };
});
window.onblur = stop;
let initial = "";
field.onfocus = () => { initial = field.value; field.select(); };
const hint = "Enter HP, -damage or +healing.";
field.oninput = () => field.setCustomValidity(field.value && !hpInput(field.value) ? hint : "");
field.onblur = () => {
  const value = field.value.trim();
  if (value && value !== initial) {
    const parsed = hpInput(value);
    if (parsed) change(parsed,true);
    else void OBR.notification.show(hint,"WARNING");
  }
  field.setCustomValidity("");
  field.value = current;
};
field.onkeydown = e => {
  e.stopPropagation();
  if (e.key === "Escape") field.value = initial;
  if (e.key === "Enter" || e.key === "Escape") field.blur();
};
OBR.onReady(async () => {
  if (await OBR.player.getRole() !== "GM") return;
  OBR.scene.items.onChange(render);
  render(await OBR.scene.items.getItems([id]));
});
