export const ID = "com.nealenssle.obr-token-hits";
export const HITS_KEY = `${ID}/hits`;
export const HP_REFRESH = `${ID}/refresh-hp`;
export const AC_KEY = `${ID}/ac`;
export const MENU_ID = `${ID}/menu`;
export const TOOL_ID = `${ID}/tool`;
export const MODE_ID = `${ID}/mode`;
export const DEFAULT_ZERO_LABEL = "DEAD";
export const MAX_ZERO_LABEL_LENGTH = 16;
export const MAX_HITS = 15;
export const MAX_HP_PER_BOX = 999;
export const DEFAULT_OFFSET_PX = 0;
export const DEFAULT_HP_PER_BOX = 5;
const LEGACY_HP_PER_BOX = 1;

export function readAC(value: unknown): number | null {
  return Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= 99
    ? value as number : null;
}

export type Hits = {
  version: 1;
  maximum: number;
  remaining: number;
  offsetPx: number;
  zeroLabel: string;
  hpPerBox: number;
};

export function readHits(value: unknown): Hits | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Partial<Hits>;
  if (!(data.version === 1 && Number.isSafeInteger(data.maximum) &&
    Number.isSafeInteger(data.remaining) && data.maximum! >= 1 &&
    data.maximum! <= MAX_HITS && data.remaining! >= 0 &&
    data.remaining! <= data.maximum!)) return null;
  const offsetPx = data.offsetPx ?? DEFAULT_OFFSET_PX;
  if (!Number.isSafeInteger(offsetPx) || offsetPx < -200 || offsetPx > 200) return null;
  const zeroLabel = (data.zeroLabel ?? DEFAULT_ZERO_LABEL);
  if (typeof zeroLabel !== "string" || !zeroLabel.trim() ||
      Array.from(zeroLabel).length > MAX_ZERO_LABEL_LENGTH || /[\x00-\x1f\x7f]/.test(zeroLabel)) return null;
  const hpPerBox = data.hpPerBox ?? LEGACY_HP_PER_BOX;
  if (!Number.isSafeInteger(hpPerBox) || hpPerBox < 1 || hpPerBox > MAX_HP_PER_BOX) return null;
  return { version: 1, maximum: data.maximum!, remaining: data.remaining!, offsetPx, zeroLabel: zeroLabel.toUpperCase(), hpPerBox };
}

export function hitsData(maximum: number, remaining = maximum, settings?: Pick<Hits, "offsetPx" | "zeroLabel" | "hpPerBox">): Hits | null {
  return maximum === 0 ? null : {
    version: 1, maximum, remaining,
    offsetPx: settings?.offsetPx ?? DEFAULT_OFFSET_PX,
    zeroLabel: (settings?.zeroLabel ?? DEFAULT_ZERO_LABEL).toUpperCase(),
    hpPerBox: settings?.hpPerBox ?? DEFAULT_HP_PER_BOX,
  };
}

export type Mode = "off" | "hits" | "hp";
export type Health = {
  mode: Mode;
  hp: number;
  maxHp: number;
  hpPerBox: number;
  offsetPx: number;
  zeroLabel: string;
};
export const MAX_HP = MAX_HITS * MAX_HP_PER_BOX;

export function readHealth(raw: unknown): Health | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Partial<Health> & {version?: number};
  const hits = readHits(raw);
  if (!hits && (data.version !== 2 || (data.mode !== "hp" && data.mode !== "off"))) return null;
  const {hp, maxHp, hpPerBox, offsetPx, zeroLabel} = data as Health;
  if (hits) {
    // An older client can overwrite counts. Trust exact values only if they still agree.
    const precise = Number.isSafeInteger(hp) && Number.isSafeInteger(maxHp) && hp >= 0 && hp <= maxHp &&
      Math.ceil(hp / hits.hpPerBox) === hits.remaining && Math.ceil(maxHp / hits.hpPerBox) === hits.maximum;
    return {mode:"hits", hp: precise ? hp : hits.remaining * hits.hpPerBox,
      maxHp: precise ? maxHp : hits.maximum * hits.hpPerBox,
      hpPerBox:hits.hpPerBox, offsetPx:hits.offsetPx, zeroLabel:hits.zeroLabel};
  }
  if (![hp,maxHp,hpPerBox,offsetPx].every(Number.isSafeInteger) || hp < 0 || hp > maxHp ||
      maxHp < 1 || maxHp > MAX_HP || hpPerBox < 1 || hpPerBox > MAX_HP_PER_BOX ||
      Math.abs(offsetPx) > 200 || !readHits(hitsData(1,1,{offsetPx,hpPerBox,zeroLabel:typeof zeroLabel === "string" ? zeroLabel : ""}))) return null;
  return {mode:data.mode!,hp,maxHp,hpPerBox,offsetPx,zeroLabel};
}

export function encodeHealth(h: Health) {
  if (h.mode !== "hits") return {...h, version:2};
  const hpPerBox = Math.max(h.hpPerBox, Math.ceil(h.maxHp / MAX_HITS));
  return {...h, ...hitsData(Math.ceil(h.maxHp/hpPerBox), Math.ceil(h.hp/hpPerBox), {...h,hpPerBox})};
}

export function hpInput(input: string): string | null {
  const value = input.trim().replace(/^[−–—﹣－]/, "-").replace(/^([+-])\s+/, "$1");
  return /^[+-]?\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? value : null;
}

export function applyHp(h: Health, input: string): Health | null {
  const value = hpInput(input);
  if (value === null) return null;
  const hp = /^[+-]/.test(value) ? h.hp + Number(value) : Number(value);
  return {...h,hp:Math.min(h.maxHp,Math.max(0,hp))};
}

export function healthColor(h: Health) {
  const fraction = h.hp / h.maxHp;
  return fraction === 1 ? "#16a34a" : fraction > .75 ? "#eab308" :
    fraction > .5 ? "#ea580c" : fraction > .25 ? "#dc2626" : "#991b1b";
}
