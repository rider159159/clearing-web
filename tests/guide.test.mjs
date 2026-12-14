// 第一次進來的提示：照順序、一次一則、做了就收、自己摸到的不講、每則只出現一次。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuide, STEPS } from '../src/game/guide.js';

const S = (over = {}) => ({ fresh: true, sproutFor: 0, treeCount: 1, maxTrees: 8, planting: false, drags: 0, zooms: 0, plants: 0, focusActs: 0, speedActs: 0, ...over });
const id = (g) => g?.id ?? null;

test('第一次來的人：五則照順序各出現一次', () => {
  const saved = [];
  const g = createGuide({ onSeen: (list) => saved.push([...list]) });
  assert.equal(id(g.update(S(), 0)), null, '一打開先不講');
  assert.equal(id(g.update(S(), 2.4)), null);
  const open = g.update(S(), 2.6);
  assert.deepEqual([open.id, open.key, open.passive], ['open', 'guide.openFresh', true]);
  assert.equal(id(g.update(S(), 11)), 'open', '開場那句亮 9 秒');
  assert.equal(id(g.update(S(), 11.7)), null, '時間到自己收');
  assert.equal(id(g.update(S(), 20)), null, '還沒發芽，不講怎麼繞著看');

  const look = g.update(S({ sproutFor: 0.1 }), 23);
  assert.deepEqual([look.id, look.key], ['look', 'guide.lookSprout'], '芽一冒出來就講，句子帶「發芽了」');
  assert.equal(id(g.update(S({ sproutFor: 5 }), 28)), 'look', '沒做就一直在');
  assert.equal(id(g.update(S({ sproutFor: 6, drags: 1 }), 29)), null, '拖了一下就收');

  assert.equal(id(g.update(S({ sproutFor: 9, drags: 1 }), 32)), null, '隔一下再講下一則');
  assert.equal(id(g.update(S({ sproutFor: 12.1, drags: 1 }), 35.1)), 'plant');
  const held = g.update(S({ sproutFor: 14, drags: 1, planting: true }), 37);
  assert.deepEqual([held.id, held.held], ['plant', true], '選了樹種正在挑位置：讓開，但不算收掉');
  assert.equal(g.update(S({ sproutFor: 15, drags: 1 }), 38).held, false, '沒種就取消：提示回來');
  assert.equal(id(g.update(S({ sproutFor: 20, drags: 1, plants: 1, treeCount: 2 }), 43)), null, '種下去就收');

  assert.equal(id(g.update(S({ sproutFor: 24, drags: 1, plants: 1, treeCount: 2 }), 47)), null);
  assert.equal(id(g.update(S({ sproutFor: 25.1, drags: 1, plants: 1, treeCount: 2 }), 48.1)), 'focus');
  assert.equal(id(g.update(S({ sproutFor: 30, drags: 1, plants: 1, treeCount: 2, focusActs: 1 }), 53)), null, '點了樹或全景就收');

  const st = S({ sproutFor: 38.1, drags: 1, plants: 1, treeCount: 2, focusActs: 1 });
  assert.equal(id(g.update(st, 61.1)), 'speed');
  assert.equal(g.finished, false);
  g.dismiss(62);
  assert.equal(id(g.update(st, 62)), null, '按 × 也是收');
  assert.equal(g.finished, true);
  assert.equal(id(g.update(st, 500)), null, '全部看過就不再出現');
  assert.deepEqual(saved.at(-1), ['open', 'look', 'plant', 'focus', 'speed'], '看過哪幾則有記下來');
});

test('一次只有一則，順序不會亂', () => {
  const g = createGuide();
  const seen = [];
  // 什麼都不做的人，每一則都要自己按 ×
  for (let now = 0; now < 200; now += 0.5) {
    // 種樹那則收掉之後才有第二棵（一開始就有兩棵的話，種樹那則會被當成「已經會了」）
    const cur = g.update(S({ sproutFor: Math.max(0, now - 23), treeCount: g.seen.includes('plant') ? 2 : 1 }), now);
    if (cur && seen.at(-1) !== cur.id) seen.push(cur.id);
    if (cur && !cur.passive && now % 10 === 0) g.dismiss(now);
  }
  assert.deepEqual(seen, STEPS.map((s) => s.id));
});

test('自己已經摸到的不講', () => {
  const g = createGuide({ seen: ['open'] });
  // 芽還沒出來就自己拖過了 → 不講「怎麼繞著看」，直接等著講種樹
  assert.equal(id(g.update(S({ drags: 2 }), 5)), null);
  assert.equal(id(g.update(S({ drags: 2, sproutFor: 1 }), 24)), null);
  assert.ok(g.seen.includes('look'));
  assert.equal(id(g.update(S({ drags: 2, sproutFor: 9 }), 33)), 'plant');
});

test('回來的人已經種了好幾棵：種樹那則略過；種滿了也略過', () => {
  const g = createGuide({ seen: ['open', 'look'] });
  assert.equal(id(g.update(S({ fresh: false, sproutFor: 20, treeCount: 3 }), 0)), null);
  assert.ok(g.seen.includes('plant'));
  assert.equal(id(g.update(S({ fresh: false, sproutFor: 26, treeCount: 3 }), 5.1)), 'focus');

  const full = createGuide({ seen: ['open', 'look'] });
  full.restart(0);      // 再看一次時自己做過的也照講，但種滿了講種樹沒有用
  const st8 = S({ fresh: false, sproutFor: 50, treeCount: 8 });
  assert.equal(id(full.update(st8, 1)), 'open');
  assert.equal(id(full.update(st8, 10.5)), null, '開場那句亮完');
  assert.equal(id(full.update(st8, 11.6)), 'look');
  assert.equal(id(full.update({ ...st8, drags: 1 }, 13)), null);
  assert.ok(full.seen.includes('plant'), '種滿了：種樹那則略過');
  assert.equal(id(full.update({ ...st8, drags: 1 }, 18.1)), 'focus', '接著講下一則');
});

test('看過的不再出現；存檔裡不認得的名字不理它', () => {
  const g = createGuide({ seen: ['open', 'look', 'plant', 'focus', 'speed', 'whatever'] });
  assert.equal(g.finished, true);
  assert.deepEqual(g.seen, ['open', 'look', 'plant', 'focus', 'speed']);
  for (let now = 0; now < 60; now += 1) assert.equal(id(g.update(S({ sproutFor: now }), now)), null);
});

test('再看一次提示：從頭來、第一則不用等、做過的也照講', () => {
  const saved = [];
  const g = createGuide({ seen: STEPS.map((s) => s.id), onSeen: (l) => saved.push([...l]) });
  const st = S({ fresh: false, sproutFor: 900, treeCount: 3, drags: 9, zooms: 4, plants: 2, focusActs: 5, speedActs: 3 });
  assert.equal(id(g.update(st, 100)), null);
  g.restart(100);
  assert.deepEqual(saved.at(-1), [], '紀錄清掉');
  const open = g.update(st, 100.5);
  assert.deepEqual([open.id, open.key], ['open', 'guide.open'], '不是剛種下的種子，用不提種子的那句');
  assert.equal(id(g.update(st, 110)), null, '開場那句亮完');
  assert.equal(id(g.update(st, 111.1)), 'look', '以前拖過也照講');
  assert.equal(g.update(st, 111.2).key, 'guide.look');
  g.dismiss(112);
  assert.equal(id(g.update(st, 118.1)), 'plant', '已經種了三棵也照講');
});

test('全部跳過', () => {
  const g = createGuide();
  g.update(S(), 3);
  g.skipAll();
  assert.equal(g.finished, true);
  assert.equal(id(g.update(S({ sproutFor: 30 }), 60)), null);
});
