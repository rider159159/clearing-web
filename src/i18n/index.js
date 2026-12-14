// 多語言接到網頁上的那一層：決定語言、記住選擇、把 HTML 裡標了 data-i18n 的地方換成對應的文字。
// 加一個語言：在 locales/ 放一個檔（鍵照 zh-Hant.js），到 meta.js 的 LOCALES 加一行、messages.js 的 MESSAGES 加進去，
// 再到 index.html 最上面那段轉址的程式加一行。
import { createI18n, detectLocale, SOURCE } from './core.js';
import { LOCALES, FALLBACK, localeById, localeFromPath } from './meta.js';
import { MESSAGES } from './messages.js';

export { LOCALES, MESSAGES };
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

// 開場：網址的 ?lang= > 網址的路徑 > 上次選的 > 瀏覽器的語言 > 英文。touch 是觸控裝置（句子裡「點」「滾輪」要換講法）
export function initI18n({ query = null, touch = false } = {}) {
  const loc = detectLocale({
    query, path: localeFromPath(location.pathname), stored: stored(),
    langs: navigator.languages?.length ? navigator.languages : [navigator.language],
    available: LOCALES.map((l) => l.id), fallback: FALLBACK,
  });
  i18n.setVariant(touch ? 'touch' : null);
  i18n.setLocale(loc);
  i18n.onChange(() => applyDom());
  applyDom();
  document.body.classList.add('i18n-ready');
  return loc;
}

// 使用者自己選的語言才記下來；網址帶 ?lang= 只管這一次。
// 選了之後網址也換成那個語言的（/ja/…），重新整理、把網址傳給別人，看到的都是同一個語言。
export function setLocale(id) {
  if (!MESSAGES[id]) return;
  try { localStorage.setItem(STORE_KEY, id); } catch { /* 隱私模式存不了就算了 */ }
  const q = new URLSearchParams(location.search);
  q.delete('lang');
  const search = q.toString();
  try { history.replaceState(history.state, '', localeById(id).path + (search ? `?${search}` : '') + location.hash); } catch { /* 換不了網址也不影響畫面 */ }
  i18n.setLocale(id);
}
export { SOURCE };
