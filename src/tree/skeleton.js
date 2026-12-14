// 樹的骨架：從 Godot 版的 3D 長大模型（tools/depth_sketch/grow3d.gd）搬過來的同一套長法。
//
// 鐵則（#90、#102）：
// - 骨架在種下的那一刻一次決定完：每根枝（limb）有出生的年齡 b、長滿要多久 d、最後的長度與粗細；
//   每片葉（elem）有出生的年齡與展開的時間。亂數全部在這裡用完，畫的時候不抽亂數。
// - 之後只會「變長（從根部往梢長）、變粗、長出新的細枝與葉」，不位移、不換畫法。
// - 長在枝上的東西（子枝、細枝、葉）要等母枝長過它的位置才出生（checkSkeleton 會驗）。
//
// 年齡是 0..1：0 種子、0.02 發芽、1 母樹（約等於年數 ÷ 60）。
import { add, sub, mul, dot, cross, len, norm, lerp, rot, perpOf, clamp, mix, smooth, dist } from './vec.js';
import { makeRng, hash2 } from './rng.js';
import { spec } from './species.js';

export const SPROUT = 0.02;
// 變粗的快慢（Godot 版是 1：粗細跟年齡成正比）。照片質感下幼樹太粗像電線桿，改成先抽高、後長粗
const GIRTH_EXP = 1.5;
const TAU = Math.PI * 2;

function invSmooth(f) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) * 0.5; if (m * m * (3 - 2 * m) < f) lo = m; else hi = m; }
  return (lo + hi) * 0.5;
}

export class Limb {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + dist(pts[i], pts[i - 1]));
    this.L = this.cum[pts.length - 1];
    this.shades = new Array(pts.length - 1).fill(1);
    this.r0 = 0.1;          // 長滿時的根部半徑
    this.r1 = 0.06;         // 長滿時的梢端半徑
    this.b = 0;             // 出生的年齡
    this.d = 0.3;           // 長滿要多久
    this.easeOut = false;   // 先快後慢（幹）；否則 S 形
    this.gexp = 1;          // 變粗的快慢；0 = 一出生就是長滿的粗細（細枝）
    this.wood = [0.43, 0.35, 0.30];
    this.sides = -1;
    this.flare = 0;         // 樹幹底部張開（長滿時多出來的半徑）
    this.depth = 0;
    this.tipF = 0.3;        // 還在長的時候，梢端相對根部的粗細比
    this.parent = -1;       // 長在哪根枝上；-1 = 從土裡長出來
    this.sAt = 0;           // 在母枝的哪個弧長位置
  }
  at(s) {
    s = clamp(s, 0, this.L);
    const { pts, cum } = this;
    for (let i = 1; i < pts.length; i++) {
      if (s <= cum[i] || i === pts.length - 1) {
        const seg = cum[i] - cum[i - 1];
        return lerp(pts[i - 1], pts[i], seg < 1e-6 ? 0 : (s - cum[i - 1]) / seg);
      }
    }
    return pts[0];
  }
  dirAt(s) {
    const { pts, cum } = this;
    for (let i = 1; i < pts.length; i++) if (s <= cum[i] || i === pts.length - 1) return norm(sub(pts[i], pts[i - 1]));
    return [0, 1, 0];
  }
  // 年齡 a 時長到全長的幾分之幾
  frac(a) {
    const u = clamp((a - this.b) / this.d, 0, 1);
    return this.easeOut ? 1 - (1 - u) * (1 - u) : smooth(u);
  }
  // 長到全長的 f 倍是哪個年齡（frac 的反函數）
  timeAt(f) {
    f = clamp(f, 0, 1);
    const u = this.easeOut ? 1 - Math.sqrt(1 - f) : invSmooth(f);
    return this.b + this.d * u;
  }
  girth(a) {
    if (this.gexp <= 0) return 1;
    return Math.pow(clamp((a - this.b) / Math.max(0.0001, 1 - this.b), 0, 1), this.gexp);
  }
}

const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

export function buildSkeleton(speciesId, seed, { detail = 1 } = {}) {
  const sp = spec(speciesId);
  if (detail < 1) {
    // 配角的樹少長一點細枝，葉子放大一點補回來
    sp.tip_twigs = Math.max(3, Math.round(sp.tip_twigs * detail));
    sp.node_twigs = Math.max(2, Math.round(sp.node_twigs * detail));
    sp.leaf_len *= 1 + (1 - detail) * 0.45;
  }
  const rng = makeRng(seed * 7919 + 13);
  const limbs = [], elems = [];
  const addLimb = (l) => { limbs.push(l); return limbs.length - 1; };

  // 幾乎直的折線：每段方向稍微偏一點
  function poly(p0, dir, length, bend, segs) {
    const out = [p0];
    let p = p0, dd = dir;
    const ref = perpOf(dir);
    for (let i = 0; i < segs; i++) {
      const axis = rot(ref, dir, rng.f() * TAU);
      dd = norm(rot(dd, axis, bend * rng.range(0.3, 1.0)));
      p = add(p, mul(dd, length / segs));
      out.push(p);
    }
    return out;
  }

  function leafColor(p, warmOk) {
    const col = warmOk && rng.f() < sp.warm_p ? rng.pick(sp.warm) : rng.pick(sp.palette);
    return shade(col, mix(0.82, 1.14, clamp((p[1] - 2) / 9, 0, 1)));   // 越高的葉子越亮
  }

  // 幼苗的時候葉子直接長在幹上（每一節一片，一節比一節高），樹冠長起來以後陸續落掉；最底下一對是子葉，最早落
  function stemLeaves(ti, size, wr, fallBase) {
    const trunk = limbs[ti];
    let s = 0.08, node = 0;
    while (s < trunk.L * 0.9) {
      const p = trunk.at(s);
      const out0 = [Math.cos(2.4 * node), 0, Math.sin(2.4 * node)];
      const isCot = node === 0;
      for (const sg of [1, -1]) {
        const o = mul(out0, sg);
        const bd = norm(add(mul(o, isCot ? 0.9 : 0.7), [0, isCot ? 0.45 : 0.55, 0]));
        let pn = cross(bd, [0, 1, 0]);
        pn = len(pn) < 0.2 ? [0, 0, -1] : norm(pn);
        elems.push({
          kind: isCot ? 1 : 0, pos: p, bd, pn, out: o, limb: ti, sAt: s, seed: rng.f(),
          b: trunk.timeAt(s / trunk.L) + 0.005 + (isCot ? 0 : 0.01),
          d: isCot ? 0.03 : 0.06,
          size: (isCot ? 0.34 : size) * Math.exp(rng.range(-0.15, 0.2)),
          wr: isCot ? 0.5 : wr,
          col: isCot ? [0.46, 0.70, 0.30] : rng.pick(sp.palette),
          fallB: isCot ? fallBase - 0.04 : fallBase + 0.015 * node + rng.f() * 0.05,
          fallD: 0.06,
        });
      }
      s += 0.17 + 0.035 * node;
      node++;
    }
  }

  // 枝上直接長幾片葉（新梢一邊長一邊有葉；成樹以後被細枝上的葉蓋住）
  function branchLeaves(li, crownC, n) {
    const par = limbs[li];
    for (let j = 0; j < n; j++) {
      const f = 0.2 + 0.7 * (j + rng.range(0, 0.6)) / n;
      const s = par.L * f;
      const p = par.at(s), axis = par.dirAt(s);
      const out = norm(sub(p, crownC));
      const perp = norm(cross(axis, [rng.range(-1, 1), rng.range(-0.3, 1), rng.range(-1, 1)]));
      const bd = norm(add(add(mul(axis, 0.35), mul(perp, 0.85)), mul(out, 0.3)));
      let pn = cross(bd, axis);
      pn = len(pn) < 0.2 ? out : norm(pn);
      elems.push({
        kind: 0, pos: p, bd, pn, out, limb: li, sAt: s, seed: rng.f(),
        b: par.timeAt(f) + 0.008 + rng.f() * 0.02, d: 0.05,
        col: leafColor(p, false),
        size: sp.leaf_len * 1.1 * Math.exp(rng.range(-0.2, 0.3)), wr: sp.leaf_w,
        fallB: 2, fallD: 0.05,
      });
    }
  }

  // 枝上（全長的 f 倍那裡）長出一束細枝，葉一片片接在細枝上
  function bunchOn(li, f, nTwigs, nLeaves, reach, crownC, lag, isTip) {
    const par = limbs[li];
    const at = par.at(par.L * f);
    const tb = par.timeAt(f);
    const out = norm(sub(at, crownC));
    for (let k = 0; k < nTwigs; k++) {
      const d = norm(add(mul(out, 0.75), mul([rng.range(-1, 1), rng.range(-0.6, 0.7), rng.range(-1, 1)], 0.65)));
      const length = reach * rng.range(0.65, 1.1);
      const droop = [0, -0.12 * length, 0];
      const mid = add(add(at, mul(d, length * 0.5)), mul(droop, 0.4));
      const end = add(add(at, mul(d, length)), droop);
      const tw = new Limb([at, mid, end]);
      tw.r0 = 0.028; tw.r1 = 0.011; tw.gexp = 0; tw.sides = 3;
      tw.b = tb + lag + rng.f() * 0.04;
      tw.d = 0.05 + rng.f() * 0.04;
      tw.wood = par.wood; tw.depth = 9; tw.parent = li; tw.sAt = par.L * f;
      tw.shades[0] = 0.95; tw.shades[1] = 0.95;
      const wi = addLimb(tw);
      const axis = norm(sub(end, at));
      for (let j = 0; j <= nLeaves; j++) {
        let t = (j + 1) / (nLeaves + 1);
        const perp = norm(cross(axis, [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)]));
        let bd = norm(add(add(mul(axis, 0.4), mul(perp, 0.9)), mul(out, 0.25)));
        let p = tw.at(tw.L * t);
        if (j === nLeaves) { bd = norm(add(axis, mul(out, 0.2))); p = end; t = 1; }   // 最後一片接在梢上
        let pn = cross(bd, axis);
        pn = len(pn) < 0.2 ? out : norm(pn);
        const flower = isTip && sp.flower_p > 0 && rng.f() < sp.flower_p;
        elems.push({
          kind: flower ? 2 : 0, pos: p, bd, pn, out, limb: wi, sAt: tw.L * t, seed: rng.f(),
          b: tw.timeAt(t) + 0.008 + rng.f() * 0.025,
          d: 0.05 + rng.f() * 0.03,
          col: flower ? shade(sp.flower_col, rng.range(0.9, 1.08)) : leafColor(p, true),
          size: sp.leaf_len * Math.exp(rng.range(-0.35, 0.45)), wr: sp.leaf_w,
          fallB: 2, fallD: 0.05,
        });
      }
    }
  }

  // 子枝：沿著母枝的 [fmin, 1] 之間長出，方位角一個接一個轉
  function genChildren(pi, crownC, depth, ns, fmin, plen, prad) {
    const par = limbs[pi];
    const az0 = rng.f() * TAU;
    for (let i = 0; i < ns; i++) {
      let f = fmin + (1 - fmin) * ((i + rng.range(0.2, 0.8)) / ns);
      if (depth === 0 && i === ns - 1) f = 1;                 // 主幹最頂的一根接著主幹往上
      const s = par.L * f;
      const p0 = par.at(s), pd = par.dirAt(s);
      const ref = perpOf(pd);
      const az = az0 + 2.4 * i + rng.range(-0.3, 0.3);
      const axis = rot(ref, pd, az);
      const spreadK = i === ns - 1 ? 0.5 : 1;                 // 最靠梢的一根接著母枝往前長，不然像剪刀的 V 字
      const depthK = [0.85, 1.05, 1.2, 1.2, 1.2][Math.min(depth, 4)];   // 幹上長出來的大枝比較直立
      let nd = rot(pd, axis, sp.spread * depthK * spreadK * rng.range(0.7, 1.25));
      nd[1] += sp.up - sp.droop * (depth + 1);
      nd = norm(nd);
      let clen = plen * sp.ratio * rng.range(0.85, 1.12);
      if (depth === 0 && f < 0.9) clen *= mix(0.38, 1, Math.pow((f - fmin) / Math.max(0.01, 1 - fmin), 0.8));   // 低處的側枝短一點
      const crad = Math.max(0.03, prad * sp.rtaper);
      const cl = new Limb(poly(p0, nd, clen, 0.16, 2));
      cl.r0 = crad; cl.r1 = Math.max(0.03, crad * 0.66);
      cl.depth = depth + 1; cl.parent = pi; cl.sAt = s; cl.wood = sp.wood;
      cl.b = par.timeAt(f) + 0.012 + rng.f() * 0.02;
      cl.d = [0.30, 0.26, 0.22, 0.18, 0.16][Math.min(depth, 4)] * rng.range(0.85, 1.15);
      cl.gexp = GIRTH_EXP;
      for (let k = 0; k < cl.shades.length; k++) cl.shades[k] = 0.9 + 0.16 * rng.f();
      const ci = addLimb(cl);
      branchLeaves(ci, crownC, depth < 2 ? 4 : 3);
      if (depth + 1 >= sp.splits.length) {
        bunchOn(ci, 1.0, sp.tip_twigs, sp.tip_leaves, sp.reach, crownC, 0.03, true);
      } else {
        for (const nf of [0.3, 0.65, 1.0]) bunchOn(ci, nf, sp.node_twigs, sp.node_leaves, sp.node_reach, crownC, 0.02 + 0.015 * depth, false);
        genChildren(ci, crownC, depth + 1, sp.splits[depth + 1], depth + 1 < 3 ? 0.78 : 0.84, clen, crad);
      }
    }
  }

  // ---- 幹：七段，很慢地長（先快後慢），一直長到成樹
  const crownC = [0, sp.crown_y, 0];
  const tp = [[0, 0, 0]];
  let q = [0, 0, 0];
  let wob = norm([rng.range(-0.05, 0.05), 1, rng.range(-0.05, 0.05)]);
  for (let i = 0; i < 7; i++) {
    wob = norm(add(wob, [rng.range(-0.05, 0.05), 0, rng.range(-0.05, 0.05)]));
    q = add(q, mul(wob, sp.trunk_len / 7));
    tp.push(q);
  }
  const tl = new Limb(tp);
  tl.r0 = sp.trunk_r; tl.r1 = sp.trunk_r * 0.68; tl.flare = 0.6 * sp.trunk_r / 0.68;
  tl.b = SPROUT; tl.d = 0.42; tl.easeOut = true; tl.wood = sp.wood; tl.depth = 0; tl.gexp = GIRTH_EXP;
  for (let i = 0; i < 7; i++) tl.shades[i] = 0.82 + 0.22 * hash2(i, 5);
  const ti = addLimb(tl);
  // ---- 根：跟著幹一起往外伸
  for (let i = 0; i < 6; i++) {
    const a = TAU * i / 6 + rng.range(-0.25, 0.25);
    const dd = [Math.cos(a), 0, Math.sin(a)];
    // 根貼著地面往外伸、越遠越埋進土裡（Godot 版是一根直直斜下來，照片質感下像帳篷的營柱）
    const reach = rng.range(1.3, 1.9) * sp.trunk_r / 0.68;
    const side = [-dd[2], 0, dd[0]];
    const wig = rng.range(-0.22, 0.22);
    const p0 = add([0, 0.34, 0], mul(dd, 0.10));
    const pa = add(add(mul(dd, reach * 0.34), [0, 0.13, 0]), mul(side, wig * 0.5));
    const pb = add(add(mul(dd, reach * 0.68), [0, 0.03, 0]), mul(side, wig));
    const p1 = add(add(mul(dd, reach), [0, -0.10, 0]), mul(side, wig * 0.6));
    const rl = new Limb([p0, pa, pb, p1]);
    rl.r0 = 0.26 * sp.trunk_r / 0.68; rl.r1 = 0.06;
    rl.b = 0.22; rl.d = 0.5; rl.gexp = GIRTH_EXP; rl.wood = sp.wood; rl.sides = 6; rl.depth = 8;
    rl.shades.fill(0.8);
    addLimb(rl);
  }
  stemLeaves(ti, sp.leaf_len * 1.2, sp.leaf_w, 0.40);
  genChildren(ti, crownC, 0, sp.splits[0] + 1, 0.56, sp.trunk_len, sp.trunk_r);
  normalizeTime(limbs, elems, 0.97);
  return { species: speciesId, sp, limbs, elems };
}

// 把最晚出生的東西長完的時間壓到 endT 以前（只壓不拉；以發芽的年齡為原點）
function normalizeTime(limbs, elems, endT) {
  let tmax = 0;
  for (const l of limbs) tmax = Math.max(tmax, l.b + l.d);
  for (const e of elems) tmax = Math.max(tmax, e.b + e.d);
  if (tmax <= endT) return;
  const k = (endT - SPROUT) / (tmax - SPROUT);
  for (const l of limbs) { l.b = SPROUT + (l.b - SPROUT) * k; l.d *= k; }
  for (const e of elems) {
    e.b = SPROUT + (e.b - SPROUT) * k; e.d *= k;
    if (e.fallB < 1.5) { e.fallB = SPROUT + (e.fallB - SPROUT) * k; e.fallD *= k; }
  }
}

// 驗骨架（鐵則的機械部分）：每根枝、每片葉的起點都在母枝上，而且出生的年齡不早於母枝長到那裡的年齡；任何枝都不會變短
export function checkSkeleton({ limbs, elems }) {
  const r = { limbs: limbs.length, elems: elems.length, limbBornEarly: 0, limbOffParent: 0, elemBornEarly: 0, elemOffParent: 0, orphan: 0, shrinking: 0 };
  for (const l of limbs) {
    if (l.parent < 0) continue;
    const par = limbs[l.parent];
    if (l.b + 1e-5 < par.timeAt(l.sAt / par.L)) r.limbBornEarly++;
    if (dist(par.at(l.sAt), l.pts[0]) > 0.02) r.limbOffParent++;
  }
  for (const e of elems) {
    if (e.limb < 0) { r.orphan++; continue; }
    const par = limbs[e.limb];
    if (e.b + 1e-5 < par.timeAt(e.sAt / par.L)) r.elemBornEarly++;
    if (dist(par.at(e.sAt), e.pos) > 0.02) r.elemOffParent++;
  }
  const prev = new Float32Array(limbs.length);
  for (let k = 0; k <= 40; k++) {
    const a = k / 40;
    for (let i = 0; i < limbs.length; i++) {
      const lc = limbs[i].L * limbs[i].frac(a);
      if (lc + 1e-6 < prev[i]) r.shrinking++;
      prev[i] = lc;
    }
  }
  return r;
}
