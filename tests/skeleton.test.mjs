// 骨架的鐵則：子枝、葉不會比母枝早出生，起點在母枝上，任何枝都不會變短；同一顆種子長出同一棵樹。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSkeleton, checkSkeleton } from '../src/tree/skeleton.js';
import { SPECIES } from '../src/tree/species.js';

for (const { id } of SPECIES) {
  test(`${id}：骨架守鐵則`, () => {
    const sk = buildSkeleton(id, 424242);
    const r = checkSkeleton(sk);
    assert.ok(r.limbs > 100 && r.elems > 1000, `枝 ${r.limbs}、葉 ${r.elems}`);
    assert.equal(r.limbBornEarly, 0);
    assert.equal(r.limbOffParent, 0);
    assert.equal(r.elemBornEarly, 0);
    assert.equal(r.elemOffParent, 0);
    assert.equal(r.orphan, 0);
    assert.equal(r.shrinking, 0);
    let tmax = 0;
    for (const l of sk.limbs) tmax = Math.max(tmax, l.b + l.d);
    for (const e of sk.elems) tmax = Math.max(tmax, e.b + e.d);
    assert.ok(tmax <= 0.9701, `全部在年齡 0.97 以前長完（實際 ${tmax.toFixed(3)}）`);
  });
}

test('同一顆種子長出同一棵樹，不同種子不一樣', () => {
  const a = buildSkeleton('camphor', 7), b = buildSkeleton('camphor', 7), c = buildSkeleton('camphor', 8);
  assert.equal(a.elems.length, b.elems.length);
  assert.deepEqual(a.limbs[20].pts, b.limbs[20].pts);
  assert.notDeepEqual(a.limbs[20].pts, c.limbs[20].pts);
});

test('配角的樹（detail 0.6）葉子比較少', () => {
  const full = buildSkeleton('camphor', 7), lite = buildSkeleton('camphor', 7, { detail: 0.6 });
  assert.ok(lite.elems.length < full.elems.length * 0.75);
});
