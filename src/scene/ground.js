import * as THREE from 'three';
import { NOISE_GLSL } from '../gl/noise.glsl.js';
import { ATMOS_GLSL, LIGHT_GLSL, WIND_GLSL } from './atmos.glsl.js';

export const MAX_TREES = 8;

// 每棵樹腳下那一圈：草讓開、土是剛翻過的深色。uTrees[i] = (x, z, 半徑)
const TREES_GLSL = /* glsl */ `
uniform vec3 uTrees[${MAX_TREES}];
uniform int uTreeN;
float treeClear(vec2 xz, float inner, float outer){
  float k = 1.0;
  for(int i=0;i<${MAX_TREES};i++){
    if(i >= uTreeN) break;
    k *= smoothstep(uTrees[i].z*inner, uTrees[i].z*outer, length(xz - uTrees[i].xy));
  }
  return k;
}
float grassPatch(vec2 xz){ return smoothstep(0.30, 0.62, fbm(xz*0.16 + 11.0)); }   // 草長得密的地方與露出土的地方
`;

// 地面：土、落葉、苔，樹影從光量體來；遠處淡出，接到糊掉的遠景上
export function createGround(shared) {
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      varying vec3 vWP;
      void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vWP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWP;
      ${NOISE_GLSL}
      ${ATMOS_GLSL}
      ${LIGHT_GLSL}
      ${TREES_GLSL}
      float relief(vec2 p){ return fbm(p*2.6)*0.7 + vnoise(p*17.0)*0.22 + vnoise(p*53.0)*0.08; }
      void main(){
        vec2 xz = vWP.xz;
        vec3 V = normalize(cameraPosition - vWP), L = uSunDir;
        float dist = length(cameraPosition - vWP);
        float n1 = fbm(xz*0.55), n2 = fbm(xz*4.3 + 3.1), n3 = vnoise(xz*31.0);
        // 土
        vec3 soil = mix(vec3(0.034,0.024,0.016), vec3(0.090,0.066,0.042), n1*0.55 + n2*0.45) * (0.72 + 0.56*n3);
        // 落葉：一小片一小片的暖色
        float litter = smoothstep(0.70, 0.84, vnoise(xz*13.0 + 7.0)*0.62 + vnoise(xz*41.0)*0.38);
        soil = mix(soil, mix(vec3(0.150,0.085,0.030), vec3(0.20,0.15,0.05), n3), litter*0.75);
        // 草底下的地是暗綠的，草稀的地方露出土
        float turfK = grassPatch(xz);
        vec3 turf = mix(vec3(0.014,0.030,0.008), vec3(0.030,0.060,0.014), n2) * (0.8 + 0.4*n3);
        // 遠處不畫一根一根的草，地面自己亮成草地的顏色，草淡出的那條線才看不出來
        float far = smoothstep(12.0, 30.0, dist);
        turf = mix(turf, vec3(0.034,0.072,0.015), far);
        vec3 alb = mix(soil, turf, turfK*0.82);
        // 樹腳下剛翻過的土
        float dug = 1.0 - treeClear(xz, 0.35, 1.0);
        alb = mix(alb, vec3(0.036,0.024,0.015)*(0.7 + 0.7*n3) + vec3(0.030,0.020,0.010)*smoothstep(0.6,0.9,vnoise(xz*90.0)), dug);
        // 用雜訊的斜率當地面的高低起伏，低角度的陽光才打得出質感
        float e = 0.03;
        float h0 = relief(xz), hx = relief(xz + vec2(e,0.0)), hz = relief(xz + vec2(0.0,e));
        float bump = (mix(0.55, 0.16, turfK) + dug*0.4) * (1.0 - 0.8*far);
        vec3 N = normalize(vec3(-(hx - h0)/e*bump*0.12, 1.0, -(hz - h0)/e*bump*0.12));
        vec2 lv = volLight(vec3(xz.x, 0.06, xz.y));
        float ndl = max(dot(N, L), 0.0);
        vec3 col = alb * ambientLight(N) * mix(0.30, 1.0, lv.y) + alb * sunColor() * ndl * lv.x * 1.6;
        // 逆光：濕土與落葉朝著太陽的方向反光
        float spec = pow(max(dot(reflect(-L, N), V), 0.0), 14.0);
        col += sunColor() * spec * lv.x * 0.022 * (0.4 + litter + dug*0.5);
        col = applyFog(col, vWP);
        float alpha = 1.0 - smoothstep(70.0, 125.0, dist);
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -50;
  mesh.frustumCulled = false;
  return mesh;
}

// 草：一叢四根，每根是一條細長的三角片，永遠側面對著鏡頭；逆光的時候葉尖會透光發亮
export function createGrass(shared, count) {
  const BL = 4, LV = 3;
  const pos = [], aB = [], index = [];
  let rs = 12345;
  const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
  for (let b = 0; b < BL; b++) {
    const ox = (rnd() - 0.5) * 0.16, oz = (rnd() - 0.5) * 0.16, hk = 0.55 + rnd() * 0.75, ph = rnd();
    const base = pos.length / 3;
    for (let l = 0; l < LV; l++) for (const s of [-1, 1]) { pos.push(s, l / LV, b); aB.push(ox, oz, hk, ph); }
    pos.push(0, 1, b); aB.push(ox, oz, hk, ph);
    for (let l = 0; l < LV - 1; l++) { const i = base + l * 2; index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    const i = base + (LV - 1) * 2; index.push(i, i + 1, i + 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(aB, 4));
  g.setIndex(index);
  const iPos = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = 30 * Math.pow(rnd(), 0.62), a = rnd() * Math.PI * 2;      // 中間密、外圍疏
    iPos.set([Math.cos(a) * r, Math.sin(a) * r, 0.7 + rnd() * 0.7, rnd()], i * 4);
  }
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 4));
  g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: shared,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aB, iPos;
      varying float vT, vSeed; varying vec2 vLight; varying vec3 vWP;
      ${NOISE_GLSL}
      ${ATMOS_GLSL}
      ${LIGHT_GLSL}
      ${WIND_GLSL}
      ${TREES_GLSL}
      void main(){
        float t = position.y, side = position.x;
        vec2 xz = iPos.xy + aB.xy * (0.6 + iPos.w);
        float turfK = grassPatch(xz);
        float dCam = length(cameraPosition.xz - xz);
        float h = 0.20 * iPos.z * aB.z * (0.18 + 0.82*turfK) * treeClear(xz, 0.55, 1.35) * (1.0 - smoothstep(18.0, 31.0, dCam));
        h *= 0.75 + 0.9*smoothstep(0.55, 0.9, vnoise(xz*0.9 + 5.0));      // 有幾叢特別高
        float ang = aB.w*6.2832 + iPos.w*40.0;
        vec2 lean = vec2(cos(ang), sin(ang)) * 0.42;
        float wv = uWind.z * (0.35 + 0.65*sin(uTime*1.6 + xz.x*0.8 + xz.y*0.6 + iPos.w*6.0)) * (0.6 + 0.4*sin(uTime*0.31 + xz.x*0.07 + xz.y*0.05));
        vec2 bend = (lean + uWind.xy*wv*1.5) * h * t*t;
        vec3 p = vec3(xz.x + bend.x, t*h*(1.0 - 0.22*t*dot(lean,lean)), xz.y + bend.y);
        vec3 toCam = normalize(cameraPosition - p);
        vec3 sideDir = normalize(cross(vec3(0.0,1.0,0.0), toCam));
        // 遠的草畫寬一點，不然細到比一個像素還小會閃
        float w = (0.0075 + 0.0011*dCam) * (1.0 - t*0.9) * (0.7 + 0.5*aB.z) * step(0.004, h);
        p += sideDir * side * w;
        vT = t; vSeed = fract(iPos.w*7.0 + aB.w);
        vWP = p;
        vLight = volLight(vec3(xz.x, 0.25, xz.y));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vT, vSeed; varying vec2 vLight; varying vec3 vWP;
      ${ATMOS_GLSL}
      ${LIGHT_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vWP), L = uSunDir;
        // 很細的草在多重取樣下，內插出來的數值會衝到 0..1 外面，先夾住（不然負的顏色開根號會變成壞值）
        float t = clamp(vT, 0.0, 1.0), seed = clamp(vSeed, 0.0, 1.0);
        vec2 lv = clamp(vLight, 0.0, 1.0);
        vec3 alb = mix(vec3(0.010,0.024,0.005), vec3(0.060,0.125,0.022), t) * (0.7 + 0.6*seed);
        alb = mix(alb, vec3(0.13,0.12,0.04), smoothstep(0.80, 1.0, seed)*0.5*t);          // 幾根枯黃的
        float back = pow(clamp(dot(-V, L)*0.5 + 0.5, 0.0, 1.0), 3.0);                         // 朝太陽看過去：草葉透光
        vec3 col = alb * ambientLight(vec3(0.0,1.0,0.0)) * mix(0.30, 1.0, lv.y) * (0.35 + 0.65*t)
                 + alb * sunColor() * lv.x * (0.30 + 0.45*t)
                 + pow(alb, vec3(0.7)) * vec3(1.2,1.2,0.35) * sunColor() * lv.x * back * t * 0.55;
        gl_FragColor = vec4(applyFog(col, vWP), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// 空氣裡飄的細塵與花粉：朝太陽看過去會發亮，離對焦距離越遠糊成越大的光斑；飄進樹影裡就暗掉
export function createMotes(shared, count = 260) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  let rs = 777;
  const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
  for (let i = 0; i < count; i++) { pos.set([(rnd() - 0.5) * 36, rnd() * 9, (rnd() - 0.5) * 36], i * 3); seed[i] = rnd(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uFocus: { value: 10 }, uPx: { value: 900 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uFocus, uPx;
      varying float vA, vSoft;
      ${ATMOS_GLSL}
      ${LIGHT_GLSL}
      ${WIND_GLSL}
      void main(){
        vec3 p = position;
        p.x += sin(uTime*0.11 + aSeed*40.0)*0.9 + uTime*0.05*uWind.x;
        p.z += cos(uTime*0.09 + aSeed*23.0)*0.9 + uTime*0.05*uWind.y;
        p.y += sin(uTime*0.17 + aSeed*61.0)*0.5;
        p.xz = mod(p.xz + 18.0, 36.0) - 18.0;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        float blur = abs(1.0/max(d, 0.3) - 1.0/uFocus);            // 離對焦距離越遠越糊
        float size = (0.004 + blur*0.035) * uPx / max(d, 0.3);
        gl_PointSize = clamp(size, 1.5, 46.0);
        vSoft = clamp(blur*9.0, 0.0, 1.0);
        vec3 dir = normalize(p - cameraPosition);
        float fwd = pow(max(dot(dir, uSunDir), 0.0), 5.0);
        float tw = 0.55 + 0.45*sin(uTime*(0.8 + aSeed*1.5) + aSeed*90.0);
        vA = (0.02 + fwd*0.75) * volLight(p).x * tw / (1.0 + gl_PointSize*gl_PointSize*0.012) * smoothstep(0.3, 1.2, d);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA, vSoft;
      ${ATMOS_GLSL}
      void main(){
        float r = length(gl_PointCoord - 0.5)*2.0;
        float disc = mix(smoothstep(1.0, 0.0, r), smoothstep(1.0, 0.82, r), vSoft);
        gl_FragColor = vec4(forestGold()*vA*disc*9.0, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 50;
  return pts;
}

// 種樹時跟著游標走的圈：綠的可以種，紅的不行
export function createCursor() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOk: { value: 1 }, uT: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float; uniform float uOk, uT; varying vec2 vUv;
      void main(){
        float r = length(vUv - 0.5)*2.0;
        float ring = smoothstep(0.06, 0.0, abs(r - 0.86 - 0.03*sin(uT*3.0)));
        float fill = smoothstep(1.0, 0.0, r)*0.18;
        float dot_ = smoothstep(0.09, 0.04, r);
        vec3 c = mix(vec3(1.0,0.25,0.12), vec3(0.55,1.0,0.42), uOk);
        gl_FragColor = vec4(c*(ring*0.9 + fill + dot_*0.8)*0.55, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.visible = false;
  mesh.renderOrder = 40;
  return mesh;
}
