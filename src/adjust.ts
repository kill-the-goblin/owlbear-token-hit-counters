import OBR,{type Item} from "@owlbear-rodeo/sdk";
import {HITS_KEY,applyHp,encodeHealth,readHealth} from "./hits";

const id = new URLSearchParams(location.search).get("id")!;
const field = document.querySelector("input")!;
let queue = Promise.resolve();
let current = "";
let timer = 0;

function change(value:string) {
  queue = queue.then(async () => {
    const selection = await OBR.player.getSelection();
    if (selection?.length !== 1 || selection[0] !== id || await OBR.player.getRole() !== "GM") return;
    await OBR.scene.items.updateItems([id],items => {
      for (const item of items) {
        if (item.layer !== "CHARACTER") continue;
        const h = readHealth(item.metadata[HITS_KEY]);
        if (h?.mode !== "hp") continue;
        const next = applyHp(h,value);
        if (next && next.hp !== h.hp) item.metadata[HITS_KEY] = encodeHealth(next);
      }
    });
  }).catch(() => {stop(); void OBR.notification.show("Could not update HP.","ERROR");});
}

function stop() { clearTimeout(timer); }

function render(items:Item[]) {
  const h = readHealth(items.find(i=>i.id===id)?.metadata[HITS_KEY]);
  document.body.hidden = h?.mode !== "hp";
  if (h?.mode !== "hp") {stop();return;}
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
field.onblur = () => {
  if (field.value !== initial && field.validity.valid && field.value) change(field.value);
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
