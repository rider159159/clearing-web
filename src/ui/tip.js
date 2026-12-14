// 提示的泡泡：貼在某個按鈕旁邊、或貼在畫面裡某棵樹旁邊，帶一個小箭頭指過去。
// 只管長相與位置；什麼時候出現、出現哪一句由 game/guide.js 決定。
import { setPhrased } from './phrase.js';

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

export function createTip({ parent, onClose }) {
  const root = document.createElement('div');
  root.className = 'tip';
  root.setAttribute('role', 'status');
  root.hidden = true;
  const text = document.createElement('p');
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'tip-x'; x.textContent = '×';
  const arrow = document.createElement('i');
  arrow.className = 'tip-arrow';
  root.append(text, x, arrow);
  parent.appendChild(root);
  x.addEventListener('click', () => onClose?.());

  let anchor = null;      // { el, side } 貼著網頁上的元素；{ point: () => [x, y] | null, side } 貼著畫面裡的一個點
  let target = null;      // 被指著的元素，加一圈柔光
  let offTimer = 0;

  function place() {
    if (root.hidden || !anchor) return;
    const vw = innerWidth, vh = innerHeight, m = 10;
    const w = root.offsetWidth, h = root.offsetHeight;
    const side = anchor.side ?? 'top';
    let ax, ay;
    if (anchor.el) {
      const r = anchor.el.getBoundingClientRect();
      ax = r.left + r.width / 2;
      ay = side === 'top' ? r.top - 6 : r.bottom + 6;
    } else {
      const p = anchor.point();
      if (!p) return;
      // 樹太高、頂端跑出畫面時，泡泡留在畫面裡
      ax = clamp(p[0], 40, vw - 40);
      ay = clamp(p[1], h + 70, vh - 130);
    }
    const left = clamp(ax - w / 2, m, Math.max(m, vw - w - m));
    const top = clamp(side === 'top' ? ay - h - 9 : ay + 9, m, Math.max(m, vh - h - m));
    root.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    root.style.setProperty('--ax', `${clamp(ax - left, 20, w - 20).toFixed(0)}px`);
    root.dataset.side = side;
  }
  function setTarget(el) {
    if (target === el) return;
    target?.classList.remove('guide-target');
    target = el;
    target?.classList.add('guide-target');
  }
  return {
    el: root,
    get shown() { return !root.hidden && root.classList.contains('on'); },
    show(str, a) {
      clearTimeout(offTimer);
      anchor = a;
      setPhrased(text, str);
      root.hidden = false;
      place();
      setTarget(a.el ?? null);
      requestAnimationFrame(() => root.classList.add('on'));
    },
    // 暫時讓開（不算收掉）
    hold(on) { root.classList.toggle('held', on); if (on) setTarget(null); else if (anchor?.el) setTarget(anchor.el); },
    hide() {
      root.classList.remove('on', 'held');
      setTarget(null);
      anchor = null;
      clearTimeout(offTimer);
      offTimer = setTimeout(() => { root.hidden = true; }, 350);
    },
    setText(str) { setPhrased(text, str); place(); },
    setCloseLabel(str) { x.setAttribute('aria-label', str); x.title = str; },
    place,
  };
}
