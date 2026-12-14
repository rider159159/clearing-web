// 空地的規則：樹齡怎麼隨時間走、哪裡可以種。
import test from 'node:test';
import assert from 'node:assert/strict';
import { secsToAge, ageOf, GROW_SECS, canPlantAt, minGap, CLEARING_R } from '../src/game/grove.js';

test('樹齡：從 0 長到 1，只會變大，長滿就停', () => {
  assert.equal(ageOf(0), 0);
  assert.equal(ageOf(GROW_SECS), 1);
  assert.equal(ageOf(GROW_SECS * 3), 1);
  let prev = -1;
  for (let t = 0; t <= GROW_SECS; t += 60) { const a = ageOf(t); assert.ok(a > prev); prev = a; }
});

test('節奏：半分鐘內發芽、半小時到小樹、一小時到成樹', () => {
  assert.ok(ageOf(15) < 0.02, '15 秒還是種子');
  assert.ok(ageOf(30) >= 0.02, '30 秒已經發芽');
  assert.ok(ageOf(1800) >= 0.33 && ageOf(1800) < 0.6, '30 分鐘是小樹');
  assert.ok(ageOf(3600) >= 0.6 && ageOf(3600) < 0.9, '1 小時是成樹');
});

test('種樹的位置：空地裡可以，貼著別的樹、空地外面、鏡頭腳下不行', () => {
  const mother = { x: 0, z: 0, scale: 1 };
  assert.ok(canPlantAt(6, -2, [mother], { x: 0, z: 15 }));
  assert.ok(!canPlantAt(1, 1, [mother], { x: 0, z: 15 }), '貼著母樹');
  assert.ok(!canPlantAt(minGap(mother) - 0.1, 0, [mother], null));
  assert.ok(canPlantAt(minGap(mother) + 0.1, 0, [mother], null));
  assert.ok(!canPlantAt(CLEARING_R + 1, 0, [], null), '空地外面');
  assert.ok(!canPlantAt(0.5, 14, [mother], { x: 0, z: 15 }), '鏡頭腳下');
  assert.ok(minGap({ scale: 0.65 }) < minGap(mother), '小一號的樹要留的距離比較短');
});

test('長到某個年齡要幾秒：跟 ageOf 互為反函數；發芽大約 23 秒', () => {
  for (const a of [0.02, 0.15, 0.33, 0.6, 0.9, 1]) assert.ok(Math.abs(ageOf(secsToAge(a)) - a) < 1e-9);
  assert.equal(secsToAge(0), 0);
  assert.equal(secsToAge(1), GROW_SECS);
  assert.ok(secsToAge(0.02) > 20 && secsToAge(0.02) < 26, `發芽 ${secsToAge(0.02).toFixed(1)} 秒`);
});
