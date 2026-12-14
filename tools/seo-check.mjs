// SEO 檢查：對「建置好、真的架起來」的網站，用 Chrome 開每個語言的頁面，檢查搜尋引擎與分享預覽會看的東西。
// 項目大致對照 Lighthouse 的 SEO 分類：狀態碼、標題、描述、語言、canonical、hreflang、robots、viewport、
// h1、字夠不夠大、按鈕夠不夠大、robots.txt、sitemap、分享圖、結構化資料、有沒有錯誤訊息。
// 用法：
//   SITE_URL=http://127.0.0.1:5331 npm run build
//   npx vite preview --host 127.0.0.1 --port 5331 &   （或 npm run preview）
//   node tools/seo-check.mjs [網址，預設 http://127.0.0.1:5331]
import puppeteer from 'puppeteer-core';
import { LOCALES, FALLBACK, localeById } from '../src/i18n/meta.js';
import { MESSAGES } from '../src/i18n/messages.js';

const SITE = (process.argv[2] || 'http://127.0.0.1:5331').replace(/\/+$/, '');
let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✔ ${name}`); } else { fail++; console.log(`  ✖ ${name} ${extra}`); } };
const get = async (u) => { const r = await fetch(u, { redirect: 'manual' }); return { status: r.status, type: r.headers.get('content-type') || '', body: r.headers.get('content-type')?.startsWith('image/') ? Buffer.from(await r.arrayBuffer()) : await r.text() }; };

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars', '--mute-audio'],
});

console.log('\n整站');
{
  const robots = await get(`${SITE}/robots.txt`);
  ok(robots.status === 200 && /^User-agent: \*\nAllow: \/\n/.test(robots.body), 'robots.txt 開放收錄', `(${robots.status} ${JSON.stringify(robots.body.slice(0, 40))})`);
  ok(robots.body.includes(`Sitemap: ${SITE}/sitemap.xml`), 'robots.txt 指到 sitemap');
  const sm = await get(`${SITE}/sitemap.xml`);
  const locs = [...sm.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  ok(sm.status === 200 && locs.length === LOCALES.length, `sitemap 列出 ${LOCALES.length} 個語言的網址`, `(${sm.status}, ${locs.length})`);
  for (const u of locs) ok((await get(u)).status === 200, `sitemap 裡的 ${u.replace(SITE, '')} 打得開`);
  const og = await get(`${SITE}/og.jpg`);
  // JPEG 的寬高寫在 SOF 區塊裡
  let w = 0, h = 0;
  for (let i = 2; i < og.body.length - 9;) { if (og.body[i] !== 0xff) break; const mk = og.body[i + 1], len = og.body.readUInt16BE(i + 2); if (mk >= 0xc0 && mk <= 0xc2) { h = og.body.readUInt16BE(i + 5); w = og.body.readUInt16BE(i + 7); break; } i += 2 + len; }
  ok(og.status === 200 && og.type === 'image/jpeg' && w === 1200 && h === 630, '分享圖是 1200×630 的 JPEG', `(${og.status} ${og.type} ${w}×${h}, ${Math.round(og.body.length / 1024)} KB)`);
  ok(og.body.length < 300 * 1024, '分享圖小於 300 KB', `(${Math.round(og.body.length / 1024)} KB)`);
  for (const f of ['/favicon.svg', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/site.webmanifest']) ok((await get(SITE + f)).status === 200, `${f} 打得開`);
}

for (const L of LOCALES) {
  console.log(`\n${L.path}`);
  const m = MESSAGES[L.id];
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 412, height: 823, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });      // 搜尋引擎用手機版的畫面看
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  const res = await page.goto(SITE + L.path, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready', { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 800));
  const raw = await res.text();
  const d = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const all = (s) => [...document.querySelectorAll(s)];
    // 看得到的字有多少比例 ≥ 12px（Lighthouse 的門檻是 60%）
    let big = 0, total = 0;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent.trim(); if (!t) continue;
      const el = n.parentElement, cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (cs.visibility === 'hidden' || cs.display === 'none' || r.width < 2 || r.height < 2 || el.closest('[hidden],.sr-only,noscript')) continue;
      total += t.length; if (parseFloat(cs.fontSize) >= 12) big += t.length;
    }
    // 看得到、按得到的按鈕：至少 24×24（WCAG 2.2 的最小觸控目標）
    const small = all('button, a[href]').filter((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return r.width > 0 && cs.visibility !== 'hidden' && !b.closest('[hidden]') && (r.width < 24 || r.height < 24); }).map((b) => `${b.textContent.trim() || b.getAttribute('aria-label')} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`);
    return {
      lang: document.documentElement.lang, title: document.title,
      desc: q('meta[name="description"]')?.content, robots: q('meta[name="robots"]')?.content,
      canonical: q('link[rel="canonical"]')?.href, viewport: q('meta[name="viewport"]')?.content,
      alts: all('link[rel="alternate"][hreflang]').map((l) => [l.hreflang, l.href]),
      h1: all('h1').map((h) => h.textContent.trim()),
      ld: all('script[type="application/ld+json"]').map((s) => s.textContent),
      imgsNoAlt: all('img:not([alt])').length, legible: total ? big / total : 1, small,
    };
  });
  ok(res.status() === 200, '狀態碼 200');
  ok(d.lang === L.hreflang, `<html lang="${L.hreflang}">`, `(${d.lang})`);
  ok(d.title === m['meta.title'], '標題是這個語言的，而且跑完 JS 也沒變', `(${d.title})`);
  ok(raw.includes(`<title>${m['meta.title']}</title>`), '標題直接寫在 HTML 裡（不用跑 JS）');
  ok(d.desc === m['meta.description'] && d.desc.length >= 25, '有描述');
  ok(d.robots && !/noindex/.test(d.robots), '開放收錄', `(${d.robots})`);
  ok(d.canonical === SITE + L.path, 'canonical 指向自己', `(${d.canonical})`);
  const want = [...LOCALES.map((o) => [o.hreflang, SITE + o.path]), ['x-default', SITE + localeById(FALLBACK).path]];
  ok(JSON.stringify(d.alts.sort()) === JSON.stringify(want.sort()), 'hreflang 一整組（含自己與 x-default）', JSON.stringify(d.alts));
  ok(/width=device-width/.test(d.viewport || ''), '有 viewport');
  ok(d.h1.length === 1 && d.h1[0].length > 0, '剛好一個 h1', JSON.stringify(d.h1));
  ok(d.ld.length === 1 && (() => { try { const j = JSON.parse(d.ld[0]); return j['@type'] === 'WebApplication' && j.inLanguage === L.hreflang; } catch { return false; } })(), '結構化資料讀得懂');
  ok(d.imgsNoAlt === 0, '圖片都有替代文字');
  ok(d.legible >= 0.6, '字夠大（≥ 12px 的字佔六成以上）', `(${Math.round(d.legible * 100)}%)`);
  ok(d.small.length === 0, '按鈕都夠大（≥ 24×24）', d.small.join('、'));
  ok(errors.length === 0, '沒有錯誤訊息', errors.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} 過、${fail} 沒過`);
process.exit(fail ? 1 : 0);
