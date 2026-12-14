import * as THREE from 'three';
import './style.css';
import { createPipeline } from './gl/pipeline.js';
import { createBackdrop } from './scene/backdrop.js';
import { createGround, createGrass, createMotes, createCursor, MAX_TREES } from './scene/ground.js';
import { LightVolume } from './scene/lightVolume.js';
import { buildSkeleton } from './tree/skeleton.js';
import { TreeView } from './tree/treeView.js';
import { SPECIES, stageOf, spec } from './tree/species.js';
import { SPROUT } from './tree/skeleton.js';
import { ageOf, secsToAge, GROW_SECS, canPlantAt, newTreeRecord, loadSave, writeSave, clearSave } from './game/grove.js';
import { createGuide, loadSeen, saveSeen } from './game/guide.js';
import { initI18n, t, num, getLocale, setLocale, onLocaleChange, LOCALES } from './i18n/index.js';
import { createTip } from './ui/tip.js';
import { setPhrased } from './ui/phrase.js';

const params = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const deg = THREE.MathUtils.degToRad;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
if (params.get('ui') === '0') document.body.classList.add('no-ui');
const coarse = matchMedia('(pointer: coarse)').matches;
// 語言最先定：連「這個瀏覽器開不了」那句都要是對的語言
initI18n({ query: params.get('lang'), touch: coarse });

// ---------- 場景 ----------
const vol = new LightVolume();
const sunAz = deg(+(params.get('sunAz') ?? -52)), sunEl = deg(+(params.get('sunEl') ?? 27));
const shared = {
  uSunDir: { value: new THREE.Vector3(Math.sin(sunAz) * Math.cos(sunEl), Math.sin(sunEl), -Math.cos(sunAz) * Math.cos(sunEl)) },
  uSkyTime: { value: 0 },
  uDawn: { value: 1.0 },
  uSkyGain: { value: +(params.get('sky') ?? 1.0) },
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3(0.86, 0.5, +(params.get('wind') ?? 0.55)) },
  tVol: { value: vol.tex },
  uVolMin: { value: new THREE.Vector3(...vol.min) },
  uVolInv: { value: new THREE.Vector3(1 / vol.size[0], 1 / vol.size[1], 1 / vol.size[2]) },
  uSunPower: { value: +(params.get('sun') ?? 2.6) },
  uAmbPower: { value: +(params.get('amb') ?? 1.0) },
  uFogLen: { value: +(params.get('fog') ?? 58) },
  uTrees: { value: Array.from({ length: MAX_TREES }, () => new THREE.Vector3(0, 0, 0)) },
  uTreeN: { value: 0 },
};
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 400);
const bgScene = new THREE.Scene();
const fgScene = new THREE.Scene();
bgScene.add(createBackdrop(shared));

let pipe;
try {
  pipe = createPipeline($('#stage'), { bgScene, fgScene, camera });
} catch (e) {
  $('#fail').hidden = false;
  window.__error = String(e);
  throw e;
}
pipe.renderer.toneMappingExposure = +(params.get('exposure') ?? 0.9);
pipe.bloom.strength = +(params.get('bloom') ?? 0.26);
if (params.has('blur')) pipe.blurMat.uniforms.uRadius.value = +params.get('blur');
if (params.has('bg')) pipe.setBgScale(+params.get('bg'));

fgScene.add(createGround(shared));
fgScene.add(createGrass(shared, +(params.get('grass') ?? (coarse ? 9000 : 20000))));
const motes = createMotes(shared, coarse ? 160 : 280);
fgScene.add(motes);
const cursor = createCursor();
fgScene.add(cursor);

// ---------- 樹 ----------
const trees = [];     // 存檔的紀錄 + view（畫面上的那棵）
let volDirty = true, lastVol = 0;
// 這次開著以來使用者做過幾次：第一次進來的提示靠這個知道「教的那件事做了沒」
const acts = { drags: 0, zooms: 0, plants: 0, focusActs: 0, speedActs: 0 };

function addTree(rec) {
  const first = trees.length === 0;
  const sk = buildSkeleton(rec.sp, rec.seed, { detail: first ? 1 : 0.7 });
  const view = new TreeView(sk, shared, { x: rec.x, z: rec.z, scale: rec.scale, rotY: rec.rot });
  view.setAge(ageOf(rec.t));
  fgScene.add(view.group);
  const tr = { ...rec, view, volAge: -1 };
  trees.push(tr);
  volDirty = true;
  refreshDock();
  return tr;
}
function plant(sp, x, z) {
  if (trees.length >= MAX_TREES) return null;
  const tr = addTree(newTreeRecord(sp, x, z, trees.length === 0));
  cam.focus = tr.id;
  save();
  return tr;
}
let noSave = false;      // 按了重來之後，離開頁面那一下不能又把舊的樹存回去
function save() { if (!noSave) writeSave(trees); }
function wipe() { noSave = true; clearSave(); }

function updateVolume(now) {
  let drift = 0;
  for (const tr of trees) drift += Math.abs(tr.view.age - tr.volAge);
  if (!volDirty && drift < 0.0025) return;
  if (now - lastVol < 140) return;
  lastVol = now; volDirty = false;
  vol.clear();
  trees.forEach((tr, i) => {
    tr.view.depositTo(vol);
    tr.volAge = tr.view.age;
    // 樹腳下讓草讓開、土翻過的那一圈，跟著樹幹變粗
    const girth = spec(tr.sp).trunk_r / 0.68;
    shared.uTrees.value[i].set(tr.x, tr.z, Math.max(0.95, (0.26 + 2.0 * Math.pow(tr.view.age, 0.8) * girth) * tr.scale));   // 剛種下時是一小塊翻過的土
  });
  shared.uTreeN.value = trees.length;
  vol.solve(shared.uSunDir.value);
}

// ---------- 鏡頭 ----------
// 站在空地上人的高度看：樹還小的時候蹲近看，樹長高就往後退，退到底之後樹冠會長出畫面外，變成「站在樹下」。
const cam = { yaw: deg(+(params.get('yaw') ?? 0)), zoom: 1, focus: null, s: null };
let planting = null;      // 正在種的樹種 id

function desiredCam() {
  const aspect = innerWidth / innerHeight;
  const f = planting ? null : trees.find((tr) => tr.id === cam.focus);
  let cx = 0, cz = 0, h = 2, spread = 0;
  if (f) { cx = f.x; cz = f.z; h = f.view.height; }
  else if (trees.length) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const tr of trees) { x0 = Math.min(x0, tr.x); x1 = Math.max(x1, tr.x); z0 = Math.min(z0, tr.z); z1 = Math.max(z1, tr.z); h = Math.max(h, tr.view.height); }
    cx = (x0 + x1) / 2; cz = (z0 + z1) / 2;
    for (const tr of trees) spread = Math.max(spread, Math.hypot(tr.x - cx, tr.z - cz) + 0.4 * tr.view.height);
  }
  let dist = clamp(h * 1.9 + 0.75, 1.15, 15.5);
  if (!f) dist = clamp(Math.max(dist, spread * 1.3 + 5), planting ? 17 : 9, 22);       // 種樹時退遠一點、站高一點，看得到比較大片的空地
  if (aspect < 1) dist *= Math.min(1.7, 1 / Math.sqrt(aspect));
  dist *= cam.zoom;
  const eye = planting ? 3.5 : lerp(0.36, 1.6, smoothstep(dist, 1.0, 5.5));
  const ty = planting ? 0.0 : Math.max(0.085, h * 0.48);
  return { cx, cz, dist, eye, ty };
}
function updateCamera(dt) {
  const d = desiredCam();
  if (!cam.s) cam.s = { ...d, yaw: cam.yaw };
  const k = 1 - Math.exp(-dt * 2.4);
  for (const key of ['cx', 'cz', 'dist', 'eye', 'ty']) cam.s[key] += (d[key] - cam.s[key]) * k;
  cam.s.yaw += (cam.yaw - cam.s.yaw) * (1 - Math.exp(-dt * 9));
  const s = cam.s;
  // 仰角有上限：畫面下緣一定留一截地面，樹再高也不會把鏡頭整個抬到看不見地
  const pitch = clamp(Math.atan2(s.ty - s.eye, s.dist), deg(-30), deg(camera.fov / 2 - 5.5));
  // 手持的輕微晃動，完全靜止反而假
  const tt = shared.uTime.value;
  const bobX = Math.sin(tt * 0.31) * 0.004 * s.dist, bobY = Math.sin(tt * 0.23 + 1.3) * 0.003 * s.dist;
  camera.position.set(s.cx + Math.sin(s.yaw) * s.dist + Math.cos(s.yaw) * bobX, s.eye + bobY, s.cz + Math.cos(s.yaw) * s.dist - Math.sin(s.yaw) * bobX);
  camera.lookAt(s.cx, s.eye + Math.tan(pitch) * s.dist, s.cz);
  camera.updateMatrixWorld();
  motes.material.uniforms.uFocus.value = s.dist;
}

// 動態解析度：量每幀花多久，跑不動就降一點解析度，跑得很順再升回來
const quality = { scale: 1, acc: 0, n: 0, cool: 0 };
function adaptQuality(dt) {
  if (params.has('pr') || document.hidden || dt > 0.25) return;
  quality.acc += dt; quality.n++;
  if (quality.n < 45) return;
  const avg = quality.acc / quality.n; quality.acc = 0; quality.n = 0;
  if (quality.cool > 0) { quality.cool--; return; }
  let next = quality.scale;
  if (avg > 1 / 44 && quality.scale > 0.5) next = Math.max(0.5, quality.scale * 0.85);
  else if (avg < 1 / 58 && quality.scale < 1) next = Math.min(1, quality.scale * 1.08);
  if (next !== quality.scale) { quality.scale = next; quality.cool = 2; doLayout(); }
}
function doLayout() {
  const w = innerWidth, h = innerHeight;
  const pr = Math.min(devicePixelRatio || 1, +params.get('pr') || 2) * quality.scale;
  pipe.resize(w, h, pr);
  camera.fov = w >= h ? 36 : lerp(36, 50, Math.min(1, (1 - w / h) / 0.5));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  motes.material.uniforms.uPx.value = h * pr / (2 * Math.tan(deg(camera.fov) / 2));
}
addEventListener('resize', doLayout);

// ---------- 操作 ----------
const stage = $('#stage');
const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ptr = { x: 0, y: 0, inside: false, down: null, pinch: null };
const touches = new Map();

function groundAt(px, py) {
  ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1), camera);
  const hit = new THREE.Vector3();
  return ray.ray.intersectPlane(groundPlane, hit) ? hit : null;
}
function treeAt(px, py) {
  let best = null, bestD = 1;
  const v = new THREE.Vector3();
  for (const tr of trees) {
    const h = tr.view.height;
    v.set(tr.x, h * 0.5, tr.z).project(camera);
    if (v.z > 1) continue;
    const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
    const dCam = camera.position.distanceTo(new THREE.Vector3(tr.x, h * 0.5, tr.z));
    const rpx = Math.max(26, Math.max(0.25, h * 0.42) / dCam * innerHeight / (2 * Math.tan(deg(camera.fov) / 2)));
    const d = Math.hypot(px - sx, py - sy) / rpx;
    if (d < bestD) { bestD = d; best = tr; }
  }
  return best;
}
function onClick(px, py) {
  if (planting) {
    const p = groundAt(px, py);
    if (p && canPlantAt(p.x, p.z, trees, camera.position)) {
      const sp = planting;
      setPlanting(null);
      plant(sp, p.x, p.z);
      acts.plants++;
      showHint(() => t('hint.planted', { species: t(`speciesIn.${sp}`) }), 4200);
    }
    return;
  }
  const hit = treeAt(px, py);
  if (hit && trees.length >= 2) acts.focusActs++;
  cam.focus = hit ? hit.id : null;
  cam.zoom = 1;
}
stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    ptr.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: cam.zoom };
    ptr.down = null;
    acts.zooms++;
  } else ptr.down = { x: e.clientX, y: e.clientY, yaw: cam.yaw, moved: false };
});
stage.addEventListener('pointermove', (e) => {
  ptr.x = e.clientX; ptr.y = e.clientY; ptr.inside = true;
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptr.pinch && touches.size === 2) {
    const [a, b] = [...touches.values()];
    cam.zoom = clamp(ptr.pinch.zoom * ptr.pinch.d / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), 0.5, 1.8);
    return;
  }
  const d = ptr.down;
  if (!d) return;
  if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) { d.moved = true; stage.classList.add('dragging'); acts.drags++; }
  if (d.moved) cam.yaw = d.yaw - (e.clientX - d.x) * 0.0055;
});
function endPointer(e) {
  touches.delete(e.pointerId);
  if (touches.size < 2) ptr.pinch = null;
  const d = ptr.down; ptr.down = null;
  stage.classList.remove('dragging');
  if (d && !d.moved && e.type === 'pointerup') onClick(e.clientX, e.clientY);
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);
stage.addEventListener('pointerleave', () => { ptr.inside = false; });
stage.addEventListener('wheel', (e) => { e.preventDefault(); acts.zooms++; cam.zoom = clamp(cam.zoom * Math.exp(e.deltaY * 0.0012), 0.5, 1.8); }, { passive: false });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!el.menu.hidden) openMenu(false); else setPlanting(null); });

// ---------- 介面 ----------
// 畫面上的字一律從 t('鍵') 拿（src/i18n/locales/），這裡不直接寫任何語言的句子
const el = {
  hint: $('#hint'), species: $('#species'), view: $('#btn-view'), speed: $('#speed'),
  name: $('#info-name'), stage: $('#info-stage'), bar: $('#info-bar'), detail: $('#info-detail'),
  menu: $('#menu'), menuBtn: $('#btn-menu'), langs: $('#langs'),
};
let speed = +(params.get('speed') ?? 1);
let hintTimer = 0, hintText = null;
// text 傳「回傳句子的函式」：換語言時重新叫一次，亮著的那行字會跟著換
function showHint(text, ms = 0) {
  clearTimeout(hintTimer);
  hintText = text || null;
  if (hintText) setPhrased(el.hint, hintText());
  el.hint.classList.toggle('on', !!hintText);
  if (hintText && ms) hintTimer = setTimeout(() => { el.hint.classList.remove('on'); hintText = null; }, ms);
}
function setPlanting(sp) {
  planting = sp;
  stage.classList.toggle('planting', !!sp);
  cursor.visible = false;
  for (const b of el.species.children) b.setAttribute('aria-pressed', String(b.dataset.sp === sp));
  if (sp) showHint(() => t('hint.planting', { species: t(`speciesIn.${sp}`) }));
  else showHint(null);
}
function refreshDock() {
  const full = trees.length >= MAX_TREES;
  for (const b of el.species.children) b.disabled = full;
  el.species.title = full ? t('dock.full', { n: MAX_TREES }) : '';
}
for (const s of SPECIES) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'chip'; b.dataset.sp = s.id; b.setAttribute('aria-pressed', 'false');
  const c = spec(s.id), col = c.flower_p > 0.5 ? c.flower_col : c.palette[0];
  const dot = document.createElement('i');
  dot.className = 'dot'; dot.style.background = `rgb(${col.map((v) => Math.round(v * 255)).join(',')})`;
  b.append(dot, document.createElement('span'));
  b.addEventListener('click', () => setPlanting(planting === s.id ? null : s.id));
  el.species.appendChild(b);
}
el.view.addEventListener('click', () => { if (trees.length >= 2) acts.focusActs++; cam.focus = null; cam.zoom = 1; });
for (const b of el.speed.querySelectorAll('button')) {
  b.setAttribute('aria-pressed', String(+b.dataset.speed === speed));
  b.addEventListener('click', () => {
    speed = +b.dataset.speed;
    acts.speedActs++;
    for (const o of el.speed.querySelectorAll('button')) o.setAttribute('aria-pressed', String(o === b));
  });
}

// 右上的選單：語言、再看一次提示、重來
function openMenu(on) {
  el.menu.hidden = !on;
  el.menuBtn.setAttribute('aria-expanded', String(on));
}
el.menuBtn.addEventListener('click', () => openMenu(el.menu.hidden));
addEventListener('pointerdown', (e) => { if (!el.menu.hidden && !e.target.closest('.menu-wrap')) openMenu(false); });
for (const l of LOCALES) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.lang = l.id; b.lang = l.id; b.textContent = l.name;
  b.setAttribute('role', 'menuitemradio');
  b.addEventListener('click', () => { setLocale(l.id); openMenu(false); });
  el.langs.appendChild(b);
}
$('#btn-guide').addEventListener('click', () => { openMenu(false); replayGuide(); });
$('#btn-reset').addEventListener('click', () => {
  openMenu(false);
  if (!confirm(t('reset.confirm'))) return;
  wipe();
  location.reload();
});

function fmtLeft(secs) {
  if (secs <= 0) return t('left.done');
  if (secs < 90) return t('left.secs', { n: Math.ceil(secs) });
  if (secs < 5400) return t('left.mins', { n: Math.round(secs / 60) });
  return t('left.hours', { n: num(secs / 3600, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
}
function refreshInfo() {
  const f = trees.find((tr) => tr.id === cam.focus);
  if (!f) {
    el.name.textContent = t('info.clearing');
    el.stage.textContent = t('info.treeCount', { count: trees.length });
    const avg = trees.reduce((s, tr) => s + tr.view.age, 0) / Math.max(1, trees.length);
    el.bar.style.width = `${(avg * 100).toFixed(1)}%`;
    el.detail.textContent = trees.length ? t('info.tapTree') : t('info.pickSpecies');
    return;
  }
  const a = f.view.age;
  el.name.textContent = t(`species.${f.sp}`);
  el.stage.textContent = t(`stage.${stageOf(a)}`);
  el.bar.style.width = `${(a * 100).toFixed(1)}%`;
  // 種子還在土裡時講「再幾秒發芽」：這時候寫離長成還有 2 小時，第一次來的人會以為要等兩小時才有動靜
  if (a < SPROUT) { el.detail.textContent = t('info.sproutIn', { n: Math.max(1, Math.ceil((secsToAge(SPROUT) - f.t) / speed)) }); return; }
  const left = fmtLeft((GROW_SECS - f.t) / speed);
  const yrs = a * 60, h = f.view.height, one = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  el.detail.textContent = t('info.detailTree', {
    age: yrs < 10 ? num(yrs, one) : num(Math.round(yrs)),
    height: h < 1 ? t('unit.cm', { n: Math.round(h * 100) }) : t('unit.m', { n: num(h, one) }),
    left,
  });
}
// 換語言：HTML 上標了 data-i18n 的由 i18n 自己換，這裡補程式產生的那些
function refreshTexts() {
  for (const b of el.species.children) b.lastChild.textContent = t(`species.${b.dataset.sp}`);
  for (const b of el.langs.children) b.setAttribute('aria-checked', String(b.dataset.lang === getLocale()));
  if (hintText) setPhrased(el.hint, hintText());
  refreshDock();
  refreshInfo();
  refreshGuideText();
}
onLocaleChange(refreshTexts);

// ---------- 第一次進來的提示 ----------
// 什麼時候講哪一句在 game/guide.js；這裡只負責把狀況餵給它，再把它要講的那句擺到對的位置。
// 截圖、看效果用的網址（demo、t、ui=0）不出提示；?guide=0 關掉。
// ?guide=1 是「看第一次進來的人會看到什麼」：從一顆種子開始、提示從頭來，而且不讀也不寫存檔與看過的紀錄。
const guideOn = !params.has('demo') && !params.has('t') && params.get('ui') !== '0' && params.get('guide') !== '0';
const guideFresh = params.get('guide') === '1';
const guide = createGuide({ seen: guideFresh ? [] : loadSeen(), onSeen: (list) => { if (!guideFresh) saveSeen(list); } });
const tip = createTip({ parent: $('#ui'), onClose: () => guide.dismiss(clock) });
let clock = 0;                // 秒，畫面在畫才走
let sproutAt = null;          // 第一棵樹發芽的那一刻（clock）
let startedFresh = false;     // 這次是從一顆還沒發芽的種子開始的
let guideId = null;           // 提示那邊現在輪到哪一則（含開場那句）
let tipNow = null;            // 正亮著的泡泡 { id, key }
const firstTree = () => trees[0];
// 每一則貼在哪裡：按鈕旁邊，或畫面裡的那棵樹旁邊
const GUIDE_ANCHOR = {
  look: () => ({ side: 'top', point: () => {
    const tr = trees.find((x) => x.id === cam.focus) ?? firstTree();
    if (!tr) return null;
    const v = new THREE.Vector3(tr.x, tr.view.topY + 0.015, tr.z).project(camera);
    return v.z > 1 ? null : [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight];
  } }),
  plant: () => ({ el: el.species, side: 'top' }),
  focus: () => ({ el: el.view, side: 'top' }),
  speed: () => ({ el: el.speed, side: 'bottom' }),
};
const guideText = (key) => t(key, { species: t(`speciesIn.${firstTree()?.sp ?? 'camphor'}`), hours: GROW_SECS / 3600 });
function refreshGuideText() {
  tip.setCloseLabel(t('guide.close'));
  if (tipNow) tip.setText(guideText(tipNow.key));
}
function updateGuide(dt) {
  clock += dt;
  if (!guideOn) return;
  const first = firstTree();
  if (sproutAt === null && first && first.view.age >= SPROUT) sproutAt = clock;
  const g = guide.update({
    fresh: startedFresh,
    sproutFor: sproutAt === null ? 0 : Math.max(0.001, clock - sproutAt),
    treeCount: trees.length, maxTrees: MAX_TREES, planting: !!planting,
    ...acts,
  }, clock);
  if ((g?.id ?? null) !== guideId) {
    guideId = g?.id ?? null;
    tipNow = null;
    tip.hide();
    if (g?.passive) showHint(() => guideText(g.key), 9000);       // 開場那一句：不擋、沒有 ×、自己淡掉
    else if (g) { tipNow = { id: g.id, key: g.key }; tip.show(guideText(g.key), GUIDE_ANCHOR[g.id]()); }
  }
  // 泡泡要讓開的時候：提示那邊說先等、選單開著、或畫面下方那行字正亮著（兩個疊在一起誰都看不清楚）
  if (tipNow) { tip.hold(g.held || !el.menu.hidden || el.hint.classList.contains('on')); tip.place(); }
}
function replayGuide() {
  guideId = null; tipNow = null; tip.hide();
  guide.restart(clock);
}

// ---------- 開場 ----------
const saved = params.has('fresh') || guideFresh ? null : loadSave()?.filter((r) => SPECIES.some((s) => s.id === r.sp));
if (params.has('demo') || params.has('t') || guideFresh) noSave = true;      // 截圖、看效果用的網址不動存檔
if (params.has('demo')) {
  // 截圖、看效果用：?demo=<年齡 0..1> 擺一片現成的林子
  const a = +params.get('demo') || 0.6, tt = secsToAge(a);
  const set = [['camphor', 0, 0, 1], ['cherry', 8.5, -3.5, 0.8], ['maple', -8, -5, 0.6], ['koelreuteria', 4.5, -11, 0.9], ['oak', -4, -12.5, 0.7], ['citrus', 13.5, -9, 0.5]];
  set.slice(0, +(params.get('n') ?? 6)).forEach(([sp, x, z, k], i) => addTree({ ...newTreeRecord(sp, x, z, i === 0), seed: 101 + i * 37, t: tt * (i === 0 ? 1 : k) }));
  cam.focus = params.has('focus') ? trees[+params.get('focus')]?.id ?? null : null;
} else if (saved?.length) {
  saved.forEach(addTree);
  cam.focus = trees.length === 1 ? trees[0].id : null;
} else {
  const first = addTree(newTreeRecord('camphor', 0, 0, true));
  cam.focus = first.id;
  startedFresh = true;
  // 第一次來的人，這句由提示那邊講（多一句「不用盯著它」）；看過提示又按重來的人講短的
  if (!guideOn || guide.seen.includes('open')) showHint(() => t('hint.firstSeed', { species: t(`speciesIn.${first.sp}`) }), 6500);
}
if (params.has('t')) for (const tr of trees) tr.t = +params.get('t');
refreshTexts();

// ---------- 迴圈 ----------
doLayout();
let last = performance.now(), saveAcc = 0, infoAcc = 1;
// 只有開著才長：照實際經過的時間算，分頁放在背景也照長（瀏覽器在背景不畫畫面，所以另外用計時器數時間）；
// 一次最多算一小段，電腦睡著、分頁被凍結回來不會補那一大段。關掉分頁就停。
let lastGrow = performance.now();
function growTick() {
  const now = performance.now();
  const d = Math.min((now - lastGrow) / 1000, document.hidden ? 90 : 5);
  lastGrow = now;
  if (d > 0) for (const tr of trees) tr.t = Math.min(GROW_SECS, tr.t + d * speed);
}
setInterval(growTick, 1000);
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;
  shared.uTime.value += dt;
  shared.uSkyTime.value += dt;
  growTick();
  for (const tr of trees) tr.view.setAge(ageOf(tr.t));
  updateVolume(now);
  updateCamera(dt);
  if (planting && ptr.inside && !ptr.down?.moved) {
    const p = groundAt(ptr.x, ptr.y);
    cursor.visible = !!p;
    if (p) {
      cursor.position.set(p.x, 0.03, p.z);
      cursor.scale.setScalar(2.4);
      cursor.material.uniforms.uOk.value = canPlantAt(p.x, p.z, trees, camera.position) ? 1 : 0;
      cursor.material.uniforms.uT.value = shared.uTime.value;
    }
  } else cursor.visible = false;
  updateGuide(dt);
  pipe.render(shared.uTime.value);
  adaptQuality(dt);
  infoAcc += dt; saveAcc += dt;
  if (infoAcc > 0.2) { infoAcc = 0; refreshInfo(); }
  if (saveAcc > 4) { saveAcc = 0; save(); }
  window.__ready = true;
  requestAnimationFrame(frame);
}
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
requestAnimationFrame(frame);

// 給截圖與流程測試用
window.__game = {
  pipe, fgScene, bgScene, shared, motes, vol,
  trees, cam, acts, plant, setPlanting, wipe, canPlantAt: (x, z) => canPlantAt(x, z, trees, camera.position),
  guide, replayGuide, tipId: () => tipNow?.id ?? null, locale: getLocale, setLocale,
  setSpeed: (s) => { speed = s; },
  setT: (secs) => { for (const tr of trees) tr.t = secs; },
  screenOf: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight]; },
};
