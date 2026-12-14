// 這片空地的規則（不碰畫面，node 裡可以直接測）：樹怎麼隨時間長、哪裡可以種、存檔。
// 只搬了 Godot 版的兩件事：「只有開著才長」跟「自己選位置種樹」。種子、等級、商店都還沒搬。

export const GROW_SECS = 7200;       // 開著兩小時從種子長到母樹（年齡 0 → 1）
export const GROW_EXP = 0.68;        // 前快後慢：約 23 秒發芽、30 分鐘到小樹、1 小時到成樹
export const CLEARING_R = 17;        // 空地半徑（公尺），外面是樹林
const SAVE_KEY = 'clearing-web.save.v1';

// 開著 t 秒的樹是幾歲（0..1）
export function ageOf(t) { return Math.min(1, Math.pow(Math.max(0, t) / GROW_SECS, GROW_EXP)); }
// 反過來：長到 a 歲要開著幾秒（「再幾秒發芽」用）
export function secsToAge(a) { return GROW_SECS * Math.pow(Math.min(1, Math.max(0, a)), 1 / GROW_EXP); }

// 這個位置能不能種：要在空地裡、不能貼著別的樹、不能種在鏡頭腳下
export function canPlantAt(x, z, trees, camPos) {
  if (Math.hypot(x, z) > CLEARING_R) return false;
  if (camPos && Math.hypot(x - camPos.x, z - camPos.z) < 2.5) return false;
  for (const t of trees) if (Math.hypot(x - t.x, z - t.z) < minGap(t)) return false;
  return true;
}
// 離一棵樹至少要多遠：樹越大要留越多（第一棵母樹最大）
export function minGap(t) { return 2.2 + 2.6 * (t.scale ?? 1); }

let nextId = 1;
export function newTreeRecord(sp, x, z, first) {
  return {
    id: nextId++, sp, x, z, t: 0,
    seed: Math.floor(Math.random() * 1e9) + 1,
    scale: first ? 1 : 0.62 + Math.random() * 0.14,     // 第一棵是母樹，之後種的小一號
    rot: Math.random() * Math.PI * 2,
  };
}

export function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!raw || raw.v !== 1 || !Array.isArray(raw.trees)) return null;
    const out = [];
    for (const r of raw.trees) {
      if (typeof r.sp !== 'string' || ![r.x, r.z, r.t, r.seed, r.scale, r.rot].every(Number.isFinite)) continue;
      out.push({ id: nextId++, sp: r.sp, x: r.x, z: r.z, t: Math.min(GROW_SECS, Math.max(0, r.t)), seed: r.seed, scale: r.scale, rot: r.rot });
    }
    return out;
  } catch { return null; }
}
export function writeSave(trees) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, trees: trees.map(({ sp, x, z, t, seed, scale, rot }) => ({ sp, x, z, t, seed, scale, rot })) }));
  } catch { /* 隱私模式存不了就算了 */ }
}
export function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* 同上 */ } }
