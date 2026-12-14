// 多語言接到網頁上的那一層：決定語言、記住選擇、把 HTML 裡標了 data-i18n 的地方換成對應的文字。
// 加一個語言：在 locales/ 放一個檔（鍵照 zh-Hant.js），再到下面的 LOCALES 加一行。
import { createI18n, detectLocale, SOURCE } from './core.js';
import zhHant from './locales/zh-Hant.js';
import en from './locales/en.js';
import ja from './locales/ja.js';

// 選單上的順序；name 用那個語言自己的寫法，看不懂目前語言的人也認得出來
export const LOCALES = [
  { id: 'zh-Hant', name: '繁體中文' },
  { id: 'en', name: 'English' },
  { id: 'ja', name: '日本語' },
];
export const MESSAGES = { 'zh-Hant': zhHant, en, ja };
const STORE_KEY = 'clearing-web.lang';

const warned = new Set();
const i18n = createI18n({
  messages: MESSAGES,
  onMissing: import.meta.env?.DEV ? (kind, what, loc) => {
    const k = `${kind}:${what}:${loc}`;
    if (!warned.has(k)) { warned.add(k); console.warn(`[i18n] ${loc} 缺 ${kind === 'key' ? '句子' : '參數'}：${what}`); }
  } : null,
});
export const t = i18n.t;
export const num = i18n.num;
export const getLocale = () => i18n.locale;
export const onLocaleChange = i18n.onChange;

function stored() { try { return localStorage.getItem(STORE_KEY); } catch { return null; } }

// 把目前語言的文字填進網頁：
//   data-i18n="鍵"                     → 元素的文字
//   data-i18n-attr="屬性:鍵;屬性:鍵"   → 元素的屬性（aria-label、title…）
export function applyDom(root = document) {
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const node of root.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of node.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) node.setAttribute(attr, t(key));
    }
  }
  if (root === document) {
    document.documentElement.lang = i18n.locale;
    document.title = t('meta.title');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'));
  }
}

// 開場：網址的 ?lang= > 上次選的 > 瀏覽器的語言 > 英文。touch 是觸控裝置（句子裡「點」「滾輪」要換講法）
export function initI18n({ query = null, touch = false } = {}) {
  const loc = detectLocale({
    query, stored: stored(),
    langs: navigator.languages?.length ? navigator.languages : [navigator.language],
    available: LOCALES.map((l) => l.id), fallback: 'en',
  });
  i18n.setVariant(touch ? 'touch' : null);
  i18n.setLocale(loc);
  i18n.onChange(() => applyDom());
  applyDom();
  document.body.classList.add('i18n-ready');
  return loc;
}

// 使用者自己選的語言才記下來；網址帶 ?lang= 只管這一次
export function setLocale(id) {
  if (!MESSAGES[id]) return;
  try { localStorage.setItem(STORE_KEY, id); } catch { /* 隱私模式存不了就算了 */ }
  i18n.setLocale(id);
}
export { SOURCE };
