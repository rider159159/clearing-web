// 多語言的核心（不碰畫面，node 裡可以直接測）。
// 文字都放在 locales/ 底下，一個語言一個檔，裡面是「鍵 → 句子」；句子裡用 {名字} 留空給程式填。
// 要看單複數的句子寫成 { one: '…', other: '…' }，用 count 這個參數挑。
// 鍵後面加 .touch 是「觸控裝置上要換的講法」（例如滾輪換成兩指），沒寫就用原本那句。

export const SOURCE = 'zh-Hant';     // 原文：其他語言缺句子時退回這個語言

// 把瀏覽器報的語言（zh-TW、en-US、ja…）對到我們有的語言；對不到回 null
export function matchLocale(tag, available) {
  if (!tag) return null;
  const lower = String(tag).trim().toLowerCase().replace(/_/g, '-');
  if (!lower) return null;
  const exact = available.find((a) => a.toLowerCase() === lower);
  if (exact) return exact;
  const [lang, ...rest] = lower.split('-');
  if (lang === 'zh') {
    // 中文要分繁簡：看寫法（Hant／Hans），沒寫就看地區
    const hant = rest.includes('hant') || (!rest.includes('hans') && rest.some((r) => ['tw', 'hk', 'mo'].includes(r)));
    const want = hant ? 'zh-hant' : 'zh-hans';
    // 目前只有繁體：簡體的使用者也先給繁體，比退到英文好讀
    return available.find((a) => a.toLowerCase() === want) ?? available.find((a) => a.toLowerCase().split('-')[0] === 'zh') ?? null;
  }
  return available.find((a) => a.toLowerCase().split('-')[0] === lang) ?? null;
}

// 決定開場用哪個語言：網址的 ?lang= > 網址的路徑（/en/、/ja/…）> 使用者上次選的 > 瀏覽器的語言順序 > 預設
export function detectLocale({ query, path, stored, langs = [], available, fallback = 'en' }) {
  for (const tag of [query, path, stored, ...langs]) {
    const m = matchLocale(tag, available);
    if (m) return m;
  }
  return available.includes(fallback) ? fallback : available[0];
}

// 句子裡用到哪些 {名字}
export function placeholders(msg) {
  const texts = typeof msg === 'string' ? [msg] : Object.values(msg);
  const out = new Set();
  for (const s of texts) for (const m of s.matchAll(/\{(\w+)\}/g)) out.add(m[1]);
  return [...out].sort();
}

export function createI18n({ messages, locale = SOURCE, source = SOURCE, onMissing = null }) {
  let cur = messages[locale] ? locale : source;
  let variant = null;
  const listeners = new Set();
  const cache = new Map();
  const memo = (kind, make) => {
    const k = `${kind}|${cur}`;
    if (!cache.has(k)) cache.set(k, make());
    return cache.get(k);
  };
  // 數字照語言的習慣寫（千分位、小數點）；opts 給 Intl.NumberFormat
  function num(value, opts) {
    return memo(`n${opts ? JSON.stringify(opts) : ''}`, () => new Intl.NumberFormat(cur, opts)).format(value);
  }
  function lookup(key) {
    const own = messages[cur];
    if (variant && own[`${key}.${variant}`] !== undefined) return own[`${key}.${variant}`];
    if (own[key] !== undefined) return own[key];
    onMissing?.('key', key, cur);
    const src = messages[source];
    if (variant && src[`${key}.${variant}`] !== undefined) return src[`${key}.${variant}`];
    return src[key];
  }
  function t(key, params = {}) {
    let msg = lookup(key);
    if (msg === undefined) return key;      // 連原文都沒有：把鍵印出來，一眼看得出漏了
    if (typeof msg === 'object') {
      const rule = memo('p', () => new Intl.PluralRules(cur)).select(Number(params.count ?? 0));
      msg = msg[rule] ?? msg.other;
    }
    return msg.replace(/\{(\w+)\}/g, (whole, name) => {
      const v = params[name];
      if (v === undefined || v === null) { onMissing?.('param', `${key}:${name}`, cur); return whole; }
      return typeof v === 'number' ? num(v) : String(v);
    });
  }
  return {
    t, num,
    get locale() { return cur; },
    get locales() { return Object.keys(messages); },
    has: (key) => messages[cur][key] !== undefined,
    setVariant(v) { variant = v || null; },
    setLocale(next) {
      if (!messages[next] || next === cur) return false;
      cur = next;
      for (const fn of listeners) fn(cur);
      return true;
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
