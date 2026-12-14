// 第一次進來的提示（不碰畫面，node 裡可以直接測）。
// 方向照 Godot 版設計文件的〈新手的前五分鐘〉：不做教學關卡、不寫一整頁教學字；
// 事情發生的當下，在旁邊冒一則小提示，做了那件事或按 × 就收掉，每一則只出現一次。
//
// 規則：照順序、一次只有一則；自己已經摸到的就不講（learned）；講了也沒用的直接略過（moot）。
// 每一則的欄位：
//   wait     上一則收掉後（第一則是開場後）至少隔幾秒才出現
//   when     這件事現在講得通嗎（例如芽冒出來了才講怎麼繞著看）
//   hold     暫時讓開（例如正在選位置種樹時，畫面下方已經有一行字在帶）
//   learned  還沒講，使用者自己就做過了 → 不講
//   moot     現在講了也做不到 → 略過
//   done     提示亮著的時候做了這件事 → 收掉
//   passive  不用做什麼，亮幾秒自己淡掉（開場那一句）
//   key      要顯示哪一句（i18n 的鍵）
export const STEPS = [
  {
    id: 'open', wait: 2.5, passive: 9,
    key: (s) => (s.fresh ? 'guide.openFresh' : 'guide.open'),
  },
  {
    id: 'look', wait: 1,
    when: (s) => s.sproutFor > 0,
    learned: (s) => s.drags > 0,
    done: (s, b) => s.drags > b.drags || s.zooms > b.zooms,
    key: (s) => (s.sproutFor < 6 && s.fresh ? 'guide.lookSprout' : 'guide.look'),
  },
  {
    id: 'plant', wait: 6,
    when: (s) => s.sproutFor >= 8,
    hold: (s) => s.planting,
    learned: (s) => s.plants > 0 || s.treeCount > 1,
    moot: (s) => s.treeCount >= s.maxTrees,
    done: (s, b) => s.plants > b.plants,
    key: () => 'guide.plant',
  },
  {
    id: 'focus', wait: 5,
    when: (s) => s.treeCount >= 2,
    hold: (s) => s.planting,
    learned: (s) => s.focusActs > 0,
    done: (s, b) => s.focusActs > b.focusActs,
    key: () => 'guide.focus',
  },
  {
    id: 'speed', wait: 8,
    hold: (s) => s.planting,
    learned: (s) => s.speedActs > 0,
    done: (s, b) => s.speedActs > b.speedActs,
    key: () => 'guide.speed',
  },
];

// s（現在的狀況）由畫面那邊每一幀給：
//   fresh       這次是從一顆還沒發芽的種子開始的
//   sproutFor   第一棵樹發芽後過了幾秒（還沒發芽是 0）
//   treeCount / maxTrees / planting
//   drags / zooms / plants / focusActs / speedActs   這次開著以來做過幾次（只會增加）
// now 是秒，畫面在畫的時候才走（分頁放背景不算），所以提示不會在沒人看的時候自己跑完。
export function createGuide({ seen = [], steps = STEPS, onSeen = null } = {}) {
  const done = new Set(seen.filter((id) => steps.some((st) => st.id === id)));
  let cur = null;            // 正亮著的那一則：{ step, base, shownAt, key, held }
  let since = null;          // 上一則收掉（或開場）的時間
  let replay = false;        // 「再看一次提示」：自己做過的也照講
  let quick = false;         // 再看一次時第一則不用等

  const mark = (id) => { done.add(id); onSeen?.([...done]); };
  function close(now) {
    if (!cur) return;
    mark(cur.step.id);
    cur = null; since = now;
  }
  function update(s, now) {
    if (since === null) since = now;
    if (cur) {
      const st = cur.step;
      if (st.passive && now - cur.shownAt >= st.passive) close(now);
      else if (st.done?.(s, cur.base)) close(now);
      else cur.held = !!st.hold?.(s);
    }
    while (!cur) {
      const st = steps.find((x) => !done.has(x.id));
      if (!st) break;
      if (st.moot?.(s) || (!replay && st.learned?.(s))) { mark(st.id); continue; }      // 靜靜略過，看下一則
      const wait = quick ? Math.min(st.wait ?? 0, 0.4) : st.wait ?? 0;
      if (now - since < wait || (st.when && !st.when(s)) || st.hold?.(s)) break;
      cur = { step: st, base: { ...s }, shownAt: now, key: st.key(s), held: false };
      quick = false;
    }
    return cur ? { id: cur.step.id, key: cur.key, held: cur.held, passive: !!cur.step.passive } : null;
  }
  return {
    update,
    dismiss(now) { close(now); },                              // 按了 ×
    restart(now) { done.clear(); onSeen?.([]); cur = null; since = now; replay = true; quick = true; },
    skipAll() { for (const st of steps) done.add(st.id); onSeen?.([...done]); cur = null; },
    get seen() { return [...done]; },
    get finished() { return steps.every((st) => done.has(st.id)); },
  };
}

const SEEN_KEY = 'clearing-web.guide.v1';
export function loadSeen() {
  try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
export function saveSeen(list) { try { localStorage.setItem(SEEN_KEY, JSON.stringify(list)); } catch { /* 隱私模式存不了就算了 */ } }
