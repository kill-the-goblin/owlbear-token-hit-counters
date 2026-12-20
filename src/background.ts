import {positionControls} from "./bars";
import OBR, { type Item, type ToolEvent } from "@owlbear-rodeo/sdk";
import { clearCounters, scheduleCounterSync, setCounterDisplay, syncCounterViewport, syncPlayerBars, tokenAtGridPoint, tokenForCounter } from "./counters";
import { HITS_KEY, HP_REFRESH, MENU_ID, MODE_ID, TOOL_ID, applyHp, encodeHealth, readHealth, readHits } from "./hits";

const pendingDeltas = new Map<string, number>();
const adjusting = new Set<string>();
let recentSingles: { tokenId: string; shiftKey: boolean; time: number }[] = [];

function adjustOne(tokenId: string, delta: -1 | 1): void {
  pendingDeltas.set(tokenId, (pendingDeltas.get(tokenId) ?? 0) + delta);
  if (!adjusting.has(tokenId)) void flushClicks(tokenId);
}

async function flushClicks(tokenId: string): Promise<void> {
  adjusting.add(tokenId);
  try {
    while (pendingDeltas.has(tokenId)) {
      const delta = pendingDeltas.get(tokenId)!;
      pendingDeltas.delete(tokenId);
      if (delta === 0 || await OBR.player.getRole() !== "GM") continue;
      await OBR.scene.items.updateItems(
        (item) => item.id === tokenId && item.layer === "CHARACTER",
        (items) => {
          for (const item of items) {
            const hits = readHealth(item.metadata[HITS_KEY]);
            if (hits?.mode !== "hits") continue;
            const next = applyHp(hits, (delta > 0 ? "+" : "") + delta * hits.hpPerBox)!;
            if (next.hp !== hits.hp) item.metadata[HITS_KEY] = encodeHealth(next);
          }
        },
      );
    }
  } catch (error: unknown) {
    console.error("Could not adjust token hits", error);
    void OBR.notification.show("Could not adjust token hits.", "ERROR");
  } finally {
    adjusting.delete(tokenId);
    if (pendingDeltas.has(tokenId)) void flushClicks(tokenId);
  }
}

function handleCounterClick(event: ToolEvent, doubleClick = false): boolean {
  const target = event.target;
  const tokenId = (target?.layer === "CHARACTER" && readHits(target.metadata[HITS_KEY])
    ? target.id : target ? tokenForCounter(target.id) : undefined) ??
    tokenAtGridPoint(event.pointerPosition);
  if (!tokenId) return true;
  const now = Date.now();
  recentSingles = recentSingles.filter((click) => now - click.time < 500);
  if (doubleClick) {
    const prior = recentSingles.filter((click) => click.tokenId === tokenId && click.shiftKey === event.shiftKey).length;
    for (let index = prior; index < 2; index += 1) adjustOne(tokenId, event.shiftKey ? 1 : -1);
    recentSingles = [];
  } else {
    recentSingles.push({ tokenId, shiftKey: event.shiftKey, time: now });
    adjustOne(tokenId, event.shiftKey ? 1 : -1);
  }
  return false;
}

OBR.onReady(async () => {
  const role = await OBR.player.getRole();
  setCounterDisplay(role);

  if (role === "GM") {
    await OBR.contextMenu.create({
      id: MENU_ID,
      icons: [{ icon: "/icon.svg", label: "Token Health", filter: {
        max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }],
      } }],
      embed: { url: "/menu.html", height: 124 },
    });
  }

  // Serialize toolbar changes so rapid conversions cannot leave a stale C shortcut.
  let modeRegistered = false;
  let toolVisible = false;
  let toolbar = Promise.resolve();
  function showHitTool(needed: boolean) {
    toolbar = toolbar.then(async () => {
      if (needed === toolVisible) return;
      if (needed) {
        if (!modeRegistered) {
          await OBR.tool.createMode({
            id: MODE_ID,
            icons: [{ icon: "/icon.svg", label: "Spend or restore a hit", filter: { activeTools: [TOOL_ID] } }],
            onToolClick(_context, event) { return handleCounterClick(event); },
            onToolDoubleClick(_context, event) { return handleCounterClick(event, true); },
          });
          modeRegistered = true;
        }
        await OBR.tool.create({
          id: TOOL_ID,
          icons: [{ icon: "/icon.svg", label: "Token Health" }],
          shortcut: "C",
          defaultMode: MODE_ID,
        });
      } else {
        await OBR.tool.remove(TOOL_ID);
        recentSingles = [];
      }
      toolVisible = needed;
    }).catch(error => console.error("Token Health toolbar", error));
  }
  let gm = role === "GM";
  function syncScene(items: Item[]) {
    scheduleCounterSync(items);
    showHitTool(gm && items.some(item =>
      item.layer === "CHARACTER" && readHits(item.metadata[HITS_KEY])));
  }

  // An editor that missed the change notification requests a fresh snapshot.
  // Discard the snapshot if a newer event arrives while it is in flight.
  let revision = 0;
  OBR.broadcast.onMessage(HP_REFRESH,async ({data})=>{
    if (!gm || typeof data !== "string") return;
    const before = revision;
    const items = await OBR.scene.items.getItems();
    if (before===revision && items.some(item=>item.id===data)) syncScene(items);
  });
  OBR.scene.items.onChange(items=>{ revision++; syncScene(items); });
  OBR.player.onChange(async () => {
    const currentRole = await OBR.player.getRole();
    gm = currentRole === "GM";
    setCounterDisplay(currentRole);
    if (await OBR.scene.isReady()) syncScene(await OBR.scene.items.getItems());
  });
  OBR.scene.onReadyChange((ready) => {
    revision++;
    if (!ready) {
      clearCounters();
      showHitTool(false);
    } else void OBR.scene.items.getItems().then(syncScene);
  });
  if (await OBR.scene.isReady()) syncScene(await OBR.scene.items.getItems());
  if (role === "GM") setInterval(() => { void positionControls(); }, 40);
  setInterval(() => { void syncCounterViewport(); }, 200);
  setInterval(() => { void syncPlayerBars(); }, 400);
});
