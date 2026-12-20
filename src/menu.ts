import OBR, {type Item} from "@owlbear-rodeo/sdk";
import {AC_KEY,HITS_KEY,HP_REFRESH,DEFAULT_HP_PER_BOX,DEFAULT_ZERO_LABEL,MAX_HP,MAX_HITS,MAX_HP_PER_BOX,
  applyHp,encodeHealth,readAC,readHealth,type Mode,type Health} from "./hits";
import "./style.css";

const fields = [...document.querySelectorAll("input")];
const modes = [...document.querySelectorAll<HTMLButtonElement>("[data-mode]")];
const status = document.querySelector<HTMLElement>("#status")!;
const total = document.querySelector("output")!;
let tokenId: string | undefined;
let draftMode: Mode = "off";
let pendingZero = false;
let queue = Promise.resolve();

function message(text = "") {
  status.hidden = !text;
  status.textContent = text;
}

function render(item?: Item) {
  const h = readHealth(item?.metadata[HITS_KEY]);
  const mode = h?.mode ?? draftMode;
  const unit = mode === "hits" ? h?.hpPerBox ?? DEFAULT_HP_PER_BOX : 1;
  const values: Record<string, string|number> = {
    maximum: h ? Math.ceil(h.maxHp/unit) : "",
    remaining: h ? Math.ceil(h.hp/unit) : pendingZero ? 0 : "",
    ac: readAC(item?.metadata[AC_KEY]) ?? "", offset: h?.offsetPx ?? 0, "hp-per-box":unit
  };
  for (const button of modes) {
    button.disabled = !item;
    button.setAttribute("aria-pressed",String(mode === button.dataset.mode));
  }
  for (const field of fields) {
    field.disabled = !item || (field.id !== "ac" && mode === "off") ||
      (!h && ["offset","hp-per-box"].includes(field.id));
    if (document.activeElement !== field) field.value = String(values[field.id]);
    if (["maximum","remaining"].includes(field.id)) field.placeholder = mode === "hits" ? "1–15" : "HP";
  }
  document.body.dataset.mode = mode;
  total.value = h ? h.hp + "/" + h.maxHp : "";
}

function update(change: (item: Item,h: Health|null) => void) {
  const id = tokenId;
  if (!id) return;
  message();
  queue = queue.then(async () => {
    if (id !== tokenId || await OBR.player.getRole() !== "GM") return;
    await OBR.scene.items.updateItems(item => item.id === id && item.layer === "CHARACTER", items => {
      for (const item of items) change(item,readHealth(item.metadata[HITS_KEY]));
    });
  }).catch(error => message(error.message || "Unable to save health.")).finally(refresh);
}

for (const button of modes) button.onclick = () => {
  const mode = button.dataset.mode as Mode;
  draftMode = mode;
  pendingZero = false;
  update((item,h) => {
    if (h) item.metadata[HITS_KEY] = encodeHealth({...h,mode});
  });
};

function integer(value: string, min: number, max: number) {
  if (!/^-?\d+$/.test(value) || Number(value)<min || Number(value)>max) throw Error("Enter "+min+" to "+max+".");
  return Number(value);
}

function save(field: string, value: string) {
  const mode = document.body.dataset.mode as Mode;
  update((item,h) => {
    if (field === "ac") {
      item.metadata[AC_KEY] = integer(value || "0",0,99) || null;
      return;
    }
    if (mode === "off" || (h && h.mode !== mode)) return;
    const limit = mode === "hits" ? MAX_HITS : MAX_HP;
    const unit = mode === "hits" ? h?.hpPerBox ?? DEFAULT_HP_PER_BOX : 1;
    if (!h) {
      const zeroRequested = pendingZero;
      const count = integer(value || "0",0,limit);
      pendingZero = field === "remaining" && !count;
      if (!count) {
        if (pendingZero) message("Enter a maximum to start at zero.");
        return;
      }
      const maxHp = count*unit;
      h = {mode,hp:field==="maximum" && zeroRequested ? 0 : maxHp,maxHp,
        offsetPx:0,zeroLabel:DEFAULT_ZERO_LABEL,hpPerBox:DEFAULT_HP_PER_BOX};
    } else if (field === "maximum") {
      const count = integer(value || "0",0,limit);
      if (!count) {
        item.metadata[HITS_KEY] = null;
        draftMode = "off";
        return;
      }
      if (count !== Math.ceil(h.maxHp/unit)) h.maxHp = count*unit;
      h.hp = Math.min(h.hp,h.maxHp);
    } else if (field === "remaining") {
      if (mode === "hp") {
        const next = applyHp(h,value);
        if (!next) throw Error("Enter HP, +healing or -damage.");
        h = next;
      } else {
        const count = integer(value,0,Math.ceil(h.maxHp/unit));
        const delta = count-Math.ceil(h.hp/unit);
        h.hp = Math.max(0,Math.min(h.maxHp,h.hp+delta*unit));
      }
    } else if (field === "offset") h.offsetPx = integer(value,-200,200);
    else if (field === "hp-per-box") {
      const next = integer(value,1,MAX_HP_PER_BOX);
      if (next !== unit) {
        h.hp = Math.ceil(h.hp/unit)*next;
        h.maxHp = Math.ceil(h.maxHp/unit)*next;
        h.hpPerBox = next;
      }
    }
    pendingZero = false;
    item.metadata[HITS_KEY] = encodeHealth(h);
  });
}

for (const field of fields) {
  field.onfocus = () => field.select();
  field.onchange = () => save(field.id,field.value.trim());
  field.onkeydown = event => {
    if (event.key === "Escape") {
      field.value = field.dataset.initial ?? "";
      field.blur();
      void refresh();
    } else if (event.key === "Enter") field.blur();
  };
  field.addEventListener("focus",()=> { field.dataset.initial = field.value; });
}

async function refresh() {
  const id = tokenId;
  const item = id ? (await OBR.scene.items.getItems([id]))[0] : undefined;
  if (id === tokenId) render(item);
}

function select(ids?: string[]) {
  const id = ids?.length === 1 ? ids[0] : undefined;
  if (id !== tokenId) {
    tokenId = id;
    draftMode = "off";
    pendingZero = false;
    message();
  }
  void refresh();
}

OBR.onReady(async () => {
  OBR.broadcast.onMessage(HP_REFRESH,({data})=>{ if (data===tokenId) void refresh(); });
  OBR.scene.items.onChange(items => render(items.find(item => item.id === tokenId)));
  OBR.player.onChange(player => select(player.selection));
  select(await OBR.player.getSelection());
});
