// 建置的最後一步（npm run build 會自動跑）：把 dist/index.html 變成每個語言各一頁（/zh-hant/、/en/、/ja/），
// 每頁的文字、標題、描述、canonical、hreflang、分享卡片、結構化資料都直接寫在 HTML 裡，搜尋引擎與分享預覽不用跑 JS 就讀得到。
// 根目錄 / 留著當「挑語言、轉過去」的那一頁。另外產生 sitemap.xml 與 robots.txt。
//
// 網址：環境變數 SITE_URL，或 site.config.json 的 url。沒設的話當作「還沒決定網域」：
// 不寫 canonical／hreflang／sitemap，而且整站不給搜尋引擎收錄，免得用測試機的臨時網址被收進去。
// 寫法照「凝」的 tools/build-i18n.mjs。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createI18n, SOURCE } from '../src/i18n/core.js';
import { LOCALES, FALLBACK, localeById } from '../src/i18n/meta.js';
import { MESSAGES } from '../src/i18n/messages.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const SEO_BLOCK = /<!-- seo:start[\s\S]*?seo:end -->/;
const REDIRECT_SCRIPT = /[ \t]*<script>(?:(?!<\/script>)[\s\S])*?root-redirect:start[\s\S]*?<\/script>\s*\n/;

export function siteUrl(env = process.env, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'site.config.json'), 'utf8'));
  return String(env.SITE_URL ?? cfg.url ?? '').trim().replace(/\/+$/, '');
}

// 一頁的 <head> 裡 SEO 那一段。root 是根目錄那一頁（會轉走，不放 canonical、hreflang、結構化資料）
function headBlock(id, site, root) {
  const L = localeById(id);
  const { t } = createI18n({ messages: MESSAGES, locale: id });
  const abs = (p) => site + p;
  const title = t('meta.title'), desc = t('meta.description'), name = t('brand.name');
  const img = `${site}/og.jpg`;
  const lines = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${escAttr(desc)}" />`,
  ];
  if (site) {
    lines.push('<meta name="robots" content="index, follow, max-image-preview:large" />');
    if (!root) {
      lines.push(`<link rel="canonical" href="${abs(L.path)}" />`);
      for (const o of LOCALES) lines.push(`<link rel="alternate" hreflang="${o.hreflang}" href="${abs(o.path)}" />`);
      lines.push(`<link rel="alternate" hreflang="x-default" href="${abs(localeById(FALLBACK).path)}" />`);
    }
  } else lines.push('<meta name="robots" content="noindex, nofollow" />');
  lines.push(
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${escAttr(name)}" />`,
    `<meta property="og:title" content="${escAttr(title)}" />`,
    `<meta property="og:description" content="${escAttr(desc)}" />`,
    `<meta property="og:locale" content="${L.ogLocale}" />`,
    ...LOCALES.filter((o) => o.id !== id).map((o) => `<meta property="og:locale:alternate" content="${o.ogLocale}" />`),
    ...(site ? [`<meta property="og:url" content="${abs(root ? '/' : L.path)}" />`] : []),
    `<meta property="og:image" content="${img}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${escAttr(t('meta.ogAlt'))}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${escAttr(title)}" />`,
    `<meta name="twitter:description" content="${escAttr(desc)}" />`,
    `<meta name="twitter:image" content="${img}" />`,
    `<meta name="twitter:image:alt" content="${escAttr(t('meta.ogAlt'))}" />`,
  );
  if (!root) {
    // 結構化資料：告訴搜尋引擎這是一個免費、在瀏覽器裡玩的遊戲
    const ld = {
      '@context': 'https://schema.org', '@type': 'WebApplication',
      name, headline: title, description: desc, inLanguage: L.hreflang,
      applicationCategory: 'GameApplication', operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript and WebGL2',
      isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      ...(site ? { url: abs(L.path), image: img } : {}),
    };
    lines.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`);
  }
  return lines.join('\n  ');
}

// 把建置好的 index.html 換成某個語言的一頁
export function renderPage(src, { id, site = '', root = false }) {
  if (!SEO_BLOCK.test(src)) throw new Error('index.html 裡找不到 seo:start／seo:end 標記');
  if (!REDIRECT_SCRIPT.test(src)) throw new Error('index.html 裡找不到根目錄轉址的那段 <script>（root-redirect:start）');
  const { t } = createI18n({ messages: MESSAGES, locale: id, onMissing: (kind, what) => { throw new Error(`${id} 缺${kind === 'key' ? '句子' : '參數'}：${what}`); } });
  let html = src;
  html = html.replace(/<html lang="[^"]*"/, `<html lang="${localeById(id).hreflang}"`);
  html = html.replace(SEO_BLOCK, headBlock(id, site, root));
  if (!root) html = html.replace(REDIRECT_SCRIPT, '');      // 各語言的頁面不轉址
  // 元素的文字：<x data-i18n="鍵">…</x>
  html = html.replace(/(<(\w+)\b[^>]*\sdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/g, (_, open, _tag, key, _old, close) => open + esc(t(key)) + close);
  // 屬性：data-i18n-attr="aria-label:鍵;title:鍵"
  html = html.replace(/<\w+\b[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g, (tag, spec) => {
    for (const pair of spec.split(';')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (!attr || !key) continue;
      const re = new RegExp(`(\\s${attr}=")[^"]*(")`);
      tag = re.test(tag) ? tag.replace(re, `$1${escAttr(t(key))}$2`) : tag.replace(/(\s*\/?>)$/, ` ${attr}="${escAttr(t(key))}"$1`);
    }
    return tag;
  });
  return html;
}

export function robotsTxt(site) {
  return site ? `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n';
}

export function sitemapXml(site) {
  const alt = LOCALES.map((o) => `    <xhtml:link rel="alternate" hreflang="${o.hreflang}" href="${site}${o.path}" />`)
    .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${site}${localeById(FALLBACK).path}" />`);
  const urls = LOCALES.map((L) => ['  <url>', `    <loc>${site}${L.path}</loc>`, ...alt, '  </url>'].join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}

// 直接執行（node tools/build-i18n.mjs）時才動 dist/
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const DIST = 'dist';
  const site = siteUrl();
  const src = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
  for (const L of LOCALES) {
    const out = path.join(DIST, L.path, 'index.html');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, renderPage(src, { id: L.id, site }));
  }
  fs.writeFileSync(path.join(DIST, 'index.html'), renderPage(src, { id: SOURCE, site, root: true }));
  fs.writeFileSync(path.join(DIST, 'robots.txt'), robotsTxt(site));
  const sm = path.join(DIST, 'sitemap.xml');
  if (site) fs.writeFileSync(sm, sitemapXml(site));
  else fs.rmSync(sm, { force: true });
  console.log(site
    ? `i18n／SEO：已產生 ${LOCALES.map((l) => l.path).join('、')}、sitemap.xml、robots.txt（${site}）`
    : `i18n／SEO：已產生 ${LOCALES.map((l) => l.path).join('、')}。還沒設定網域（site.config.json 的 url 或 SITE_URL），整站先不開放搜尋引擎收錄`);
}
