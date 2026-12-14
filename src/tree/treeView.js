import * as THREE from 'three';
import { NOISE_GLSL } from '../gl/noise.glsl.js';
import { ATMOS_GLSL, LIGHT_GLSL, WIND_GLSL } from '../scene/atmos.glsl.js';
import { SPROUT } from './skeleton.js';
import { sub, norm, mix, clamp, smooth, lerp, dot, mul } from './vec.js';

// 把骨架畫成一棵會長大的樹。
// - 枝幹：年齡變了就重排一次頂點（只畫到目前長到的那一段，粗細照年齡），成本跟「已經長出來的枝」成正比，苗的時候幾乎不花時間。
// - 葉子：每片葉是一個小方片，出生年齡寫在頂點資料裡，展開、落葉都在顯示卡上照 uAge 算，樹長大時完全不用重傳。
//   方片上畫的不是一片葉，而是一小枝（六七片小葉），這樣一萬多個方片看起來是八九萬片葉子。

const toLin = (c) => [Math.pow(c[0], 2.2), Math.pow(c[1], 2.2), Math.pow(c[2], 2.2)];
const FLARE_RINGS = [0.012, 0.03, 0.055, 0.09, 0.13, 0.18, 0.25, 0.34];
const sidesOf = (l) => (l.depth === 9 ? 3 : l.sides > 0 ? l.sides : [14, 9, 7, 5, 5][Math.min(l.depth, 4)]);

const BARK_VERT = /* glsl */ `
attribute vec2 aUV; attribute vec3 aCol; attribute float aRad;
varying vec3 vN, vWP, vCol; varying vec2 vUV2, vLight; varying float vRad;
${ATMOS_GLSL}
${LIGHT_GLSL}
${WIND_GLSL}
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.xyz += sway(wp.xyz);
  vN = normalize(mat3(modelMatrix) * normal);
  vWP = wp.xyz; vCol = aCol; vUV2 = aUV; vRad = aRad;
  // 往外推一點再查光量體，樹幹才不會被自己擋黑
  vLight = volLight(wp.xyz + vN*(aRad + 0.45) + uSunDir*0.5);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BARK_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN, vWP, vCol; varying vec2 vUV2, vLight; varying float vRad;
${NOISE_GLSL}
${ATMOS_GLSL}
${LIGHT_GLSL}
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition - vWP), L = uSunDir;
  float rad = max(vRad, 0.004);
  float big = clamp(rad/0.6, 0.0, 1.0);
  // 樹皮：直向的溝紋，樹幹越粗紋路越多越深；接縫用 sin/cos 包一圈才不會有一條線
  float ang = vUV2.x * 6.2832;
  vec2 bp = vec2(cos(ang), sin(ang)) * (1.6 + 5.0*big);
  float ridge = fbm(vec2(bp.x*2.2 + bp.y*1.7, vUV2.y*1.5/(0.35 + rad)) + bp*0.8);
  float furrow = smoothstep(0.30, 0.62, ridge);
  vec3 alb = max(vCol, 0.0) * (0.42 + 0.85*furrow) * mix(1.0, 0.72, big);
  // 嫩莖是綠的，變粗才木質化
  alb = mix(vec3(0.085,0.150,0.035), alb, smoothstep(0.014, 0.060, rad));
  // 苔：樹幹底部與朝上的那一面
  float moss = smoothstep(0.52, 0.80, fbm(bp*0.9 + vUV2.y*0.7 + 3.0) + N.y*0.30 + (1.0 - smoothstep(0.0, 2.2, vWP.y))*0.22) * smoothstep(0.07, 0.30, rad);
  alb = mix(alb, vec3(0.030,0.066,0.012)*(0.6 + 0.9*furrow), moss*0.75);
  float sunVis = clamp(vLight.x, 0.0, 1.0), skyVis = clamp(vLight.y, 0.0, 1.0);
  float diff = clamp((dot(N, L) + 0.22)/1.22, 0.0, 1.0) * (0.55 + 0.6*furrow);
  // 逆光：樹幹朝太陽那一側的邊緣被打亮一條
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * smoothstep(-0.1, 0.5, dot(N, L)) * max(dot(-V, L), 0.0);
  vec3 col = alb * ambientLight(N) * mix(0.30, 1.0, skyVis)
           + alb * sunColor() * diff * sunVis
           + sunColor() * rim * sunVis * 0.05;
  gl_FragColor = vec4(applyFog(col, vWP), 1.0);
}`;

const LEAF_VERT = /* glsl */ `
attribute vec3 iPos, iBd, iPn, iOut, iCol;
attribute vec4 iTime, iMisc;      // iTime = 出生、展開多久、開始落、落多久；iMisc = 長度、寬長比、亂數、種類
uniform float uAge, uLeafScale;
varying vec2 vUv, vLight; varying vec3 vN, vSide, vOut, vCol, vWP; varying vec4 vInfo;
${ATMOS_GLSL}
${LIGHT_GLSL}
${WIND_GLSL}
void main(){
  float u = clamp((uAge - iTime.x)/iTime.y, 0.0, 1.0);
  float k = u*u*(3.0 - 2.0*u);
  if(uAge > iTime.z){ float fu = clamp((uAge - iTime.z)/iTime.w, 0.0, 1.0); k *= 1.0 - fu*fu*(3.0 - 2.0*fu); }
  float kind = iMisc.w;
  float size = iMisc.x * (0.25 + 0.75*k) * mix(0.82, 1.0, clamp(uAge/0.5, 0.0, 1.0)) * step(0.02, k) * uLeafScale;
  if(kind > 0.5 && kind < 1.5) size *= 0.55;                 // 幼苗幹上的葉：畫小一點比較像真的苗
  float asp = (kind > 0.5 && kind < 1.5) ? iMisc.y : 0.8;      // 方片的寬長比
  vec3 bd = normalize(mat3(modelMatrix) * iBd);
  vec3 pn = normalize(mat3(modelMatrix) * iPn);
  vec3 side = normalize(cross(pn, bd));
  pn = cross(bd, side);
  // 風吹葉子：每片葉繞著自己的葉柄各自抖
  float ph = iMisc.z * 6.2832;
  float fl = (sin(uTime*(2.6 + iMisc.z*2.2) + ph) * 0.22 + sin(uTime*(6.5 + iMisc.z*3.0) + ph*1.7) * 0.07) * uWind.z;
  vec3 s2 = side*cos(fl) + pn*sin(fl);
  vec3 n2 = pn*cos(fl) - side*sin(fl);
  float sc = length(modelMatrix[0].xyz);
  vec3 base = (modelMatrix * vec4(iPos, 1.0)).xyz;
  float L = size * sc, W = L * asp;
  vec3 p = base + bd*(position.x*L) + s2*(position.y*W) + n2*(abs(position.y)*W*0.30);   // 中間折一下成淺淺的 V 字
  p.y -= position.x*position.x*L*0.10;                         // 葉尖往下垂一點
  p += sway(base);
  vUv = position.xy; vN = n2; vSide = s2; vCol = iCol; vWP = p;
  vOut = normalize(mat3(modelMatrix) * iOut);
  vInfo = vec4(kind, iMisc.z, 1.0 - clamp((uAge - iTime.x)/0.14, 0.0, 1.0), asp);
  vLight = volLight(base + uSunDir*0.4);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const LEAF_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv, vLight; varying vec3 vN, vSide, vOut, vCol, vWP; varying vec4 vInfo;
${ATMOS_GLSL}
${LIGHT_GLSL}
float h1(float n){ return fract(sin(n*91.345 + 13.7)*43758.5453); }
// 一片葉的形狀：q.x 從葉基到葉尖、q.y 是離中脈多遠；回傳「離邊緣多遠」（負的在葉子裡面）
float leafSd(vec2 q, float len, float wid, out float t){
  t = q.x/len;
  if(t < 0.0) return length(q);
  if(t > 1.0) return length(q - vec2(len, 0.0));
  return abs(q.y) - wid * 2.0*sqrt(t*(1.0 - t)) * (1.14 - 0.44*t);
}
void main(){
  float kind = vInfo.x, seed = vInfo.y, asp = vInfo.w;
  vec2 p = vec2(vUv.x, vUv.y*asp);
  float d = 1.0, id = 0.0, tt = 0.0, across = 0.0;
  vec3 tint = vec3(1.0);
  if(kind < 0.5){
    // 一小枝：中間一根細梗，兩邊交錯長六片小葉，梢上再一片
    d = max(abs(p.y) - 0.009, max(p.x - 0.74, -p.x));
    for(int i=0;i<6;i++){
      float fi = float(i);
      float sgn = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
      float ang = (0.98 - 0.055*fi + (h1(seed*7.0 + fi) - 0.5)*0.40) * sgn;
      vec2 dir = vec2(cos(ang), sin(ang));
      vec2 q = p - vec2(0.05 + 0.125*fi, 0.0);
      vec2 lq = vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x)));
      float t; float di = leafSd(lq, 0.33*(1.0 - 0.045*fi)*(0.82 + 0.36*h1(seed*3.0 + fi*1.7)), 0.062, t);
      if(di < d){ d = di; id = fi + 1.0; tt = t; across = lq.y; }
    }
    float t; float di = leafSd(p - vec2(0.70, 0.0), 0.30, 0.060, t);
    if(di < d){ d = di; id = 7.0; tt = t; across = p.y; }
  } else if(kind < 1.5){
    // 單片葉（子葉、幼苗的葉）
    d = leafSd(p - vec2(0.02, 0.0), 0.96, asp*0.46, tt); id = 1.0; across = p.y;
  } else {
    // 一小簇花：三朵五瓣的小花
    for(int i=0;i<3;i++){
      float fi = float(i);
      vec2 c = vec2(0.24 + 0.25*fi, (h1(seed*5.0 + fi) - 0.5)*0.42);
      vec2 q = p - c; float r = length(q), a = atan(q.y, q.x) + h1(seed + fi)*6.28;
      float di = r - 0.135*(0.62 + 0.38*abs(cos(a*2.5)));
      if(di < d){ d = di; id = fi + 1.0; tt = r/0.135; across = 0.0; }
    }
  }
  float aa = max(fwidth(d), 1e-4);
  float alpha = clamp(0.5 - d/aa, 0.0, 1.0);
  if(alpha < 0.04) discard;

  vec3 V = normalize(cameraPosition - vWP), L = uSunDir;
  vec3 N = normalize(vN);
  // 每片小葉各自歪一點、沿中脈微微捲起來，受光才不會整枝一樣
  N = normalize(N + vSide*((h1(seed*11.0 + id) - 0.5)*0.9 + across*5.0));
  if(dot(N, V) < 0.0) N = -N;
  vec3 alb = max(vCol, 0.0) * (0.78 + 0.44*h1(seed*17.0 + id*2.3));
  if(kind < 1.5){
    alb *= 0.86 + 0.22*tt;
    alb = mix(alb, vec3(0.30,0.46,0.10), vInfo.z*0.38);                    // 新葉偏淺、偏黃綠
    alb *= 1.0 + 0.35*smoothstep(0.006, 0.0, abs(across));                  // 中脈
    tint = vec3(1.25, 1.20, 0.42);
  } else {
    alb = mix(vec3(0.85,0.62,0.12), alb, smoothstep(0.10, 0.34, tt));       // 花心
    tint = vec3(1.10, 1.02, 1.00);
  }
  float sunVis = clamp(vLight.x, 0.0, 1.0), skyVis = clamp(vLight.y, 0.0, 1.0);
  // 樹冠當成一團來打光：葉面自己的方向只佔四成，其餘看它在樹冠的哪一側
  vec3 Nc = normalize(mix(N, normalize(vOut), 0.6));
  float diff = clamp((dot(Nc, L) + 0.30)/1.30, 0.0, 1.0);
  float back = clamp(-dot(N, L), 0.0, 1.0);                                // 太陽照在葉子的背面：光透過來
  vec3 trans = pow(alb, vec3(0.72)) * tint;
  // 樹蔭裡的葉子也不是全黑：四周的葉子與霧會把光散進來，背後是亮霧的葉子還會微微透光
  vec3 amb = ambientLight(Nc) * mix(0.42, 1.0, skyVis);
  vec3 col = alb * amb
           + trans * amb * 0.30
           + alb * sunColor() * diff * sunVis * 0.85
           + trans * sunColor() * back * sunVis * 0.55;
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 42.0) * step(0.0, dot(N, L));
  col += sunColor() * spec * sunVis * 0.035;
  gl_FragColor = vec4(applyFog(col, vWP), alpha);
}`;

function leafQuad() {
  // 六個頂點的方片：x 是沿著葉柄 0..1，y 是左右 -0.5..0.5，中線那排用來折出 V 字
  const pos = new Float32Array([0, -0.5, 0, 0, 0, 0, 0, 0.5, 0, 1, -0.5, 0, 1, 0, 0, 1, 0.5, 0]);
  return { pos, index: [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5] };
}

export class TreeView {
  constructor(skeleton, shared, { x = 0, z = 0, scale = 1, rotY = 0 } = {}) {
    this.sk = skeleton;
    this.scale = scale;
    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.group.rotation.y = rotY;
    this.group.scale.setScalar(scale);
    this.group.updateMatrixWorld(true);
    this.age = -1;
    this.builtAge = -1;
    this.height = 0.05;          // 世界座標的樹高（公尺），含頂端葉子的份，鏡頭取景用
    this.topY = 0.03;            // 枝幹實際長到多高（公尺），要指著樹頂時用
    this.uAge = { value: 0 };
    this._prepLimbs();
    this._makeLimbs(shared);
    this._makeLeaves(shared);
    this._makeSeed(shared);
  }

  // ---- 枝幹
  _prepLimbs() {
    let maxV = 0, maxI = 0;
    for (const l of this.sk.limbs) {
      // 每個折點的切線與截面方向：從第一個折點一路順過去（不各算各的），管子才不會扭
      const n = l.pts.length;
      l._tan = []; l._ref = [];
      for (let j = 0; j < n; j++) {
        const a = j > 0 ? norm(sub(l.pts[j], l.pts[j - 1])) : null, b = j < n - 1 ? norm(sub(l.pts[j + 1], l.pts[j])) : null;
        l._tan.push(a && b ? norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]) : (a || b));
      }
      let ref = norm(sub([1, 0, 0], mul(l._tan[0], l._tan[0][0])));
      if (Math.abs(l._tan[0][0]) > 0.9) ref = norm(sub([0, 0, 1], mul(l._tan[0], l._tan[0][2])));
      for (let j = 0; j < n; j++) {
        const t = l._tan[j];
        ref = norm(sub(ref, mul(t, dot(ref, t))));
        l._ref.push(ref);
      }
      // 要放截面的位置：折點，加上樹幹底部張開那一段多放幾圈
      const ss = l.cum.slice(0, n - 1);
      if (l.flare > 0) for (const f of FLARE_RINGS) ss.push(l.L * f);
      ss.sort((p, q) => p - q);
      l._ss = ss;
      l._sides = sidesOf(l);
      const rings = ss.length + 2;
      maxV += rings * (l._sides + 1);
      maxI += (rings - 1) * l._sides * 6;
    }
    this.maxV = maxV; this.maxI = maxI;
  }
  _makeLimbs(shared) {
    const g = new THREE.BufferGeometry();
    this.aPos = new Float32Array(this.maxV * 3);
    this.aNor = new Float32Array(this.maxV * 3);
    this.aUV = new Float32Array(this.maxV * 2);
    this.aCol = new Float32Array(this.maxV * 3);
    this.aRad = new Float32Array(this.maxV);
    this.idx = new Uint32Array(this.maxI);
    const dyn = (arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', dyn(this.aPos, 3));
    g.setAttribute('normal', dyn(this.aNor, 3));
    g.setAttribute('aUV', dyn(this.aUV, 2));
    g.setAttribute('aCol', dyn(this.aCol, 3));
    g.setAttribute('aRad', dyn(this.aRad, 1));
    g.setIndex(dyn(this.idx, 1));
    g.setDrawRange(0, 0);
    this.limbGeo = g;
    this.limbMat = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: BARK_VERT, fragmentShader: BARK_FRAG });
    this.limbMesh = new THREE.Mesh(g, this.limbMat);
    this.limbMesh.frustumCulled = false;
    this.group.add(this.limbMesh);
    for (const l of this.sk.limbs) l._woodLin = toLin(l.wood);
  }
  _buildLimbs(a) {
    const { aPos, aNor, aUV, aCol, aRad, idx } = this;
    let v = 0, ii = 0, top = 0;
    const samples = this.limbSamples = [];     // 給光量體用：[x, y, z, 遮擋面積]
    for (const l of this.sk.limbs) {
      if (a <= l.b) continue;
      const fr = l.frac(a);
      if (fr <= 0.0005) continue;
      const Lc = l.L * fr, gf = l.girth(a), tipf = mix(l.tipF, 0.66, fr), fl = l.flare * gf;
      const sides = l._sides, ss = l._ss, pts = l.pts, cum = l.cum, n = pts.length;
      const minR = l.depth === 0 ? 0.006 : 0.012 + (l.sides === 6 ? 0.02 : 0);     // 剛發芽的莖要夠細
      let ring = 0, seg = 1, prevS = 0;
      const emit = (s, capK) => {
        while (seg < n - 1 && s > cum[seg]) seg++;
        const sl = cum[seg] - cum[seg - 1];
        const u = sl < 1e-6 ? 0 : clamp((s - cum[seg - 1]) / sl, 0, 1);
        const p = lerp(pts[seg - 1], pts[seg], u);
        const t = norm(lerp(l._tan[seg - 1], l._tan[seg], u));
        let r1 = lerp(l._ref[seg - 1], l._ref[seg], u);
        r1 = norm(sub(r1, mul(t, dot(r1, t))));
        const r2 = [t[1] * r1[2] - t[2] * r1[1], t[2] * r1[0] - t[0] * r1[2], t[0] * r1[1] - t[1] * r1[0]];
        let rr = l.gexp <= 0 ? mix(l.r0, l.r1, s / Lc) : l.r0 * gf * mix(1, tipf, s / Lc);
        if (fl > 0) rr += fl * Math.pow(1 - s / l.L, 5);
        rr = Math.max(rr, minR);
        let px = p[0], py = p[1], pz = p[2];
        if (l.depth === 8) py -= (1 - gf) * 0.36;      // 根還細的時候埋在土裡，變粗了才露出地面
        if (capK > 0) { px += t[0] * rr * 0.9; py += t[1] * rr * 0.9; pz += t[2] * rr * 0.9; rr *= 0.06; }   // 梢端收成一個圓頭
        const sh = l.shades[Math.min(seg - 1, l.shades.length - 1)];
        const wl = l._woodLin;
        for (let k = 0; k <= sides; k++) {
          const ang = (k / sides) * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang);
          const nx = r1[0] * c + r2[0] * sn, ny = r1[1] * c + r2[1] * sn, nz = r1[2] * c + r2[2] * sn;
          aPos[v * 3] = px + nx * rr; aPos[v * 3 + 1] = py + ny * rr; aPos[v * 3 + 2] = pz + nz * rr;
          aNor[v * 3] = nx; aNor[v * 3 + 1] = ny; aNor[v * 3 + 2] = nz;
          aUV[v * 2] = k / sides; aUV[v * 2 + 1] = s;
          aCol[v * 3] = wl[0] * sh; aCol[v * 3 + 1] = wl[1] * sh; aCol[v * 3 + 2] = wl[2] * sh;
          aRad[v] = rr;
          v++;
        }
        if (ring > 0) {
          const b0 = v - 2 * (sides + 1), b1 = v - (sides + 1);
          for (let k = 0; k < sides; k++) {
            idx[ii++] = b0 + k; idx[ii++] = b1 + k; idx[ii++] = b0 + k + 1;
            idx[ii++] = b0 + k + 1; idx[ii++] = b1 + k; idx[ii++] = b1 + k + 1;
          }
        }
        if (capK === 0) {
          if (py > top) top = py;
          if (ring > 0 && rr > 0.03) samples.push(px, py, pz, 2 * rr * (s - prevS) * 2);
          prevS = s;
        }
        ring++;
      };
      for (let i = 0; i < ss.length; i++) { if (ss[i] >= Lc - 1e-5) break; emit(ss[i], 0); }
      emit(Lc, 0);
      emit(Lc, 1);
    }
    this.limbGeo.setDrawRange(0, ii);
    for (const k of ['position', 'normal', 'aUV', 'aCol', 'aRad']) this.limbGeo.attributes[k].needsUpdate = true;
    this.limbGeo.index.needsUpdate = true;
    this.height = Math.max(0.05, (top + (a > 0.12 ? 0.5 : 0.12)) * this.scale);
    this.topY = Math.max(0.03, top * this.scale);
    this.builtAge = a;
  }

  // ---- 葉
  _makeLeaves(shared) {
    const E = this.sk.elems, n = E.length;
    const iPos = new Float32Array(n * 3), iBd = new Float32Array(n * 3), iPn = new Float32Array(n * 3), iOut = new Float32Array(n * 3), iCol = new Float32Array(n * 3);
    const iTime = new Float32Array(n * 4), iMisc = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const e = E[i];
      iPos.set(e.pos, i * 3); iBd.set(e.bd, i * 3); iPn.set(e.pn, i * 3); iOut.set(e.out, i * 3);
      const c = toLin(e.col);
      iCol.set(e.kind === 2 ? c : [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9], i * 3);
      iTime.set([e.b, e.d, e.fallB, e.fallD], i * 4);
      iMisc.set([e.size, e.wr, e.seed, e.kind], i * 4);
    }
    const q = leafQuad();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(q.pos, 3));
    g.setIndex(q.index);
    const inst = (arr, k) => new THREE.InstancedBufferAttribute(arr, k);
    g.setAttribute('iPos', inst(iPos, 3)); g.setAttribute('iBd', inst(iBd, 3)); g.setAttribute('iPn', inst(iPn, 3));
    g.setAttribute('iOut', inst(iOut, 3)); g.setAttribute('iCol', inst(iCol, 3));
    g.setAttribute('iTime', inst(iTime, 4)); g.setAttribute('iMisc', inst(iMisc, 4));
    g.instanceCount = n;
    this.leafMat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uAge: this.uAge, uLeafScale: { value: 1 } },
      vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG,
      side: THREE.DoubleSide, alphaToCoverage: true,
    });
    this.leafMesh = new THREE.Mesh(g, this.leafMat);
    this.leafMesh.frustumCulled = false;
    this.group.add(this.leafMesh);
    this.leafGeo = g;
  }

  // ---- 種子：發芽前躺在土上，發芽後慢慢縮進土裡
  _makeSeed(shared) {
    const mat = new THREE.ShaderMaterial({
      uniforms: shared,
      vertexShader: /* glsl */ `
        varying vec3 vN, vWP; varying vec2 vLight;
        ${ATMOS_GLSL}
        ${LIGHT_GLSL}
        void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vWP = wp.xyz; vN = normalize(mat3(modelMatrix)*normal); vLight = volLight(wp.xyz + vec3(0.0,0.3,0.0)); gl_Position = projectionMatrix*viewMatrix*wp; }`,
      fragmentShader: /* glsl */ `
        precision highp float; varying vec3 vN, vWP; varying vec2 vLight;
        ${ATMOS_GLSL}
        ${LIGHT_GLSL}
        void main(){
          vec3 N = normalize(vN), V = normalize(cameraPosition - vWP);
          vec3 alb = vec3(0.11,0.060,0.026) * (0.8 + 0.4*sin(vWP.x*190.0 + vWP.z*140.0));
          vec3 col = alb*ambientLight(N)*mix(0.3,1.0,vLight.y) + alb*sunColor()*clamp((dot(N,uSunDir)+0.2)/1.2,0.0,1.0)*vLight.x;
          col += sunColor()*pow(1.0 - max(dot(N,V),0.0), 3.0)*max(dot(-V,uSunDir),0.0)*0.04*vLight.x;
          gl_FragColor = vec4(applyFog(col, vWP), 1.0);
        }`,
    });
    this.seedMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat);
    this.group.add(this.seedMesh);
  }

  setAge(a) {
    a = clamp(a, 0, 1);
    if (a === this.age) return false;
    this.age = a;
    this.uAge.value = a;
    const eps = 0.00003 + a * 0.0004;
    const rebuilt = this.builtAge < 0 || Math.abs(a - this.builtAge) > eps;
    if (rebuilt) this._buildLimbs(a);
    // 種子
    const sk = a < SPROUT ? 1 : 1 - clamp((a - SPROUT) / 0.05, 0, 1);
    this.seedMesh.visible = sk > 0.02;
    if (this.seedMesh.visible) {
      const r = 0.045 * sk / this.scale;                       // 種子不跟著樹的大小放大
      this.seedMesh.scale.set(r, r * 0.68, r * 0.82);
      this.seedMesh.position.set(0.02 / this.scale, r * 0.5, 0);
      this.seedMesh.rotation.z = 0.3;
    }
    return rebuilt;
  }

  // 把這棵樹現在的葉子與枝幹放進光量體
  depositTo(vol) {
    const a = this.age, E = this.sk.elems, m = this.group.matrixWorld.elements, s = this.scale;
    const grow = mix(0.82, 1, clamp(a / 0.5, 0, 1));
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      if (a <= e.b) continue;
      let k = smooth(clamp((a - e.b) / e.d, 0, 1));
      if (a > e.fallB) k *= 1 - smooth(clamp((a - e.fallB) / e.fallD, 0, 1));
      if (k <= 0.02) continue;
      const L = e.size * (0.25 + 0.75 * k) * grow * s * (e.kind === 1 ? 0.55 : 1);
      const area = L * L * (e.kind === 1 ? e.wr * 0.7 : 0.30);    // 一小枝大約佔方片的三成
      const p = e.pos;
      vol.deposit(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], area);
    }
    const S = this.limbSamples || [];
    for (let i = 0; i < S.length; i += 4) {
      const x = S[i], y = S[i + 1], z = S[i + 2];
      vol.deposit(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], S[i + 3] * s * s);
    }
  }

  dispose() {
    this.limbGeo.dispose(); this.leafGeo.dispose(); this.limbMat.dispose(); this.leafMat.dispose();
    this.seedMesh.geometry.dispose(); this.seedMesh.material.dispose();
  }
}
