// SEO：建置出來的每一頁有沒有對的語言、標題、描述、canonical、hreflang、分享卡片、結構化資料；
// 沒設網域時整站不給收錄；根目錄轉址挑的語言跟網頁裡挑的一樣。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { renderPage, robotsTxt, sitemapXml } from '../tools/build-i18n.mjs';
import { LOCALES, FALLBACK, localeById, localeFromPath } from '../src/i18n/meta.js';
import { detectLocale, SOURCE } from '../src/i18n/core.js';
import { MESSAGES } from '../src/i18n/messages.js';

const SRC = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SITE = 'https://clearing.example';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const all = (html, re) => [...html.matchAll(re)].map((m) => m[1]);
const one = (html, re, what) => { const m = all(html, re); assert.equal(m.length, 1, `${what} 應該剛好一個，實際 ${m.length} 個`); return m[0]; };
const meta = (html, attr, name) => one(html, new RegExp(`<meta ${attr}="${name.replace(/:/g, '\\:')}" content="([^"]*)"`, 'g'), `${attr}=${name}`);
const noComments = (html) => html.replace(/<!--[\s\S]*?-->/g, '');

for (const L of LOCALES) {
  test(`${L.id}（${L.path}）：語言、標題、描述、canonical、hreflang、分享卡片、結構化資料`, () => {
    const m = MESSAGES[L.id];
    const html = renderPage(SRC, { id: L.id, site: SITE });
    assert.match(html, new RegExp(`<html lang="${L.hreflang}"`));
    assert.equal(one(html, /<title>([^<]*)<\/title>/g, 'title'), esc(m['meta.title']));
    assert.equal(meta(html, 'name', 'description'), escAttr(m['meta.description']));
    assert.equal(meta(html, 'name', 'robots'), 'index, follow, max-image-preview:large');
    assert.equal(one(html, /<link rel="canonical" href="([^"]*)"/g, 'canonical'), SITE + L.path);
    // hreflang：每個語言各一條、x-default 一條，而且每一頁都列一樣的一組（互相指得到）
    const alts = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((x) => [x[1], x[2]]));
    assert.deepEqual(alts, { ...Object.fromEntries(LOCALES.map((o) => [o.hreflang, SITE + o.path])), 'x-default': SITE + localeById(FALLBACK).path });
    assert.equal(meta(html, 'property', 'og:url'), SITE + L.path);
    assert.equal(meta(html, 'property', 'og:locale'), L.ogLocale);
    assert.deepEqual(all(html, /<meta property="og:locale:alternate" content="([^"]*)"/g).sort(), LOCALES.filter((o) => o !== L).map((o) => o.ogLocale).sort());
    assert.equal(meta(html, 'property', 'og:title'), escAttr(m['meta.title']));
    assert.equal(meta(html, 'property', 'og:image'), `${SITE}/og.jpg`, '分享圖要是完整網址，不然很多平台抓不到');
    assert.equal(meta(html, 'property', 'og:image:alt'), escAttr(m['meta.ogAlt']));
    assert.equal(meta(html, 'name', 'twitter:card'), 'summary_large_image');
    const ld = JSON.parse(one(html, /<script type="application\/ld\+json">([^<]*)<\/script>/g, 'JSON-LD'));
    assert.equal(ld['@type'], 'WebApplication');
    assert.equal(ld.inLanguage, L.hreflang);
    assert.equal(ld.url, SITE + L.path);
    assert.equal(ld.name, m['brand.name']);
    assert.doesNotMatch(html, /root-redirect/, '各語言的頁面不能轉址');
  });

  test(`${L.id}：網頁上的字在 HTML 裡就已經是這個語言（搜尋引擎不用跑 JS）`, () => {
    const m = MESSAGES[L.id];
    const html = renderPage(SRC, { id: L.id, site: SITE });
    let n = 0;
    for (const [, key, text] of html.matchAll(/\sdata-i18n="([^"]+)"[^>]*>([^<]*)</g)) { assert.equal(text, esc(m[key]), key); n++; }
    for (const [tag, spec] of html.matchAll(/<\w+\b[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g)) {
      for (const pair of spec.split(';')) {
        const [a, key] = pair.split(':');
        assert.ok(tag.includes(` ${a}="${escAttr(m[key])}"`), `${a} → ${key}：${tag}`);
        n++;
      }
    }
    assert.ok(n >= 15, `換了 ${n} 處`);
    assert.match(html, /<h1 class="brand">/, '有一個 h1');
    if (L.id !== 'zh-Hant' && L.id !== 'ja') {
      // 英文頁：除了註解，不該還有中文
      const leftover = noComments(html).match(/.{0,20}[㐀-鿿].{0,20}/);
      assert.equal(leftover, null, `英文頁裡還有中文：${leftover?.[0]}`);
    }
  });
}

test('根目錄 /：留著轉址、文字是繁中原文、不放 canonical／hreflang／結構化資料', () => {
  const html = renderPage(SRC, { id: SOURCE, site: SITE, root: true });
  assert.match(html, /<html lang="zh-Hant"/);
  assert.match(html, /root-redirect:start/);
  assert.doesNotMatch(html, /rel="canonical"|hreflang=|application\/ld\+json/);
  assert.equal(meta(html, 'property', 'og:url'), `${SITE}/`);
  assert.equal(one(html, /<title>([^<]*)<\/title>/g, 'title'), esc(MESSAGES[SOURCE]['meta.title']));
});

test('還沒設網域：每一頁都不給收錄，也不寫 canonical／hreflang／網址', () => {
  for (const L of LOCALES) {
    const html = renderPage(SRC, { id: L.id, site: '' });
    assert.equal(meta(html, 'name', 'robots'), 'noindex, nofollow');
    assert.doesNotMatch(html, /rel="canonical"|hreflang=|og:url/);
    assert.equal(meta(html, 'property', 'og:image'), '/og.jpg');
  }
  assert.equal(robotsTxt(''), 'User-agent: *\nDisallow: /\n');
});

test('有網域：robots.txt 指到 sitemap；sitemap 列出每個語言、每筆都帶整組 hreflang', () => {
  assert.equal(robotsTxt(SITE), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  const xml = sitemapXml(SITE);
  assert.deepEqual(all(xml, /<loc>([^<]+)<\/loc>/g), LOCALES.map((L) => SITE + L.path));
  assert.equal(all(xml, /<xhtml:link rel="alternate" hreflang="([^"]+)"/g).length, LOCALES.length * (LOCALES.length + 1));
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset /);
});

test('每個語言的網址不重複，也都有句子', () => {
  assert.equal(new Set(LOCALES.map((l) => l.path)).size, LOCALES.length);
  assert.deepEqual(LOCALES.map((l) => l.id).sort(), Object.keys(MESSAGES).sort());
  assert.ok(localeById(FALLBACK));
  for (const L of LOCALES) {
    assert.equal(localeFromPath(L.path), L.id);
    assert.equal(localeFromPath(`${L.path}?demo=1`.split('?')[0]), L.id);
    assert.equal(localeFromPath(L.path.toUpperCase()), L.id);
  }
  assert.equal(localeFromPath('/'), null);
  assert.equal(localeFromPath('/fr/'), null);
  assert.equal(localeFromPath(''), null);
});

// 把 index.html 最上面那段轉址的程式拿出來，在假的瀏覽器環境裡跑
const REDIRECT_JS = SRC.match(/<script>((?:(?!<\/script>)[\s\S])*?root-redirect:start[\s\S]*?)<\/script>/)[1];
function runRedirect({ pathname = '/', search = '', hash = '', stored = null, langs = ['en-US'], storageThrows = false }) {
  let to = null;
  const ctx = {
    URLSearchParams,
    location: { pathname, search, hash, replace: (u) => { to = u; } },
    localStorage: { getItem: (k) => { if (storageThrows) throw new Error('blocked'); return k === 'clearing-web.lang' ? stored : null; } },
    navigator: { languages: langs, language: langs[0] },
  };
  vm.runInNewContext(REDIRECT_JS, ctx);
  return to;
}

test('根目錄轉址：挑的語言跟網頁裡 detectLocale 挑的一樣', () => {
  const cases = [
    { langs: ['en-US'] }, { langs: ['zh-TW'] }, { langs: ['zh-CN'] }, { langs: ['zh_TW'] }, { langs: ['ja-JP'] }, { langs: ['ja'] },
    { langs: ['fr-FR', 'ja', 'en'] }, { langs: ['de-DE'] }, { langs: [] }, { langs: ['EN-gb'] },
    { stored: 'ja', langs: ['zh-TW'] }, { stored: 'en', langs: ['ja'] }, { stored: 'xx', langs: ['ja'] },
    { search: '?lang=zh-Hant', stored: 'ja', langs: ['en'] }, { search: '?lang=fr', langs: ['ja'] },
    { storageThrows: true, langs: ['ja'] },
  ];
  for (const c of cases) {
    const query = new URLSearchParams(c.search ?? '').get('lang');
    const want = localeById(detectLocale({ query, stored: c.storageThrows ? null : c.stored ?? null, langs: c.langs, available: LOCALES.map((l) => l.id), fallback: FALLBACK })).path;
    assert.equal(runRedirect(c), want + (c.search ?? ''), JSON.stringify(c));
  }
});

test('根目錄轉址：網址後面的參數與 # 留著；已經在語言網址上就不轉', () => {
  assert.equal(runRedirect({ search: '?demo=0.5&guide=1', hash: '#x', langs: ['zh-TW'] }), '/zh-hant/?demo=0.5&guide=1#x');
  assert.equal(runRedirect({ pathname: '/index.html', langs: ['ja'] }), '/ja/');
  for (const L of LOCALES) assert.equal(runRedirect({ pathname: L.path, langs: ['ja'] }), null);
  assert.equal(runRedirect({ pathname: '/something/', langs: ['ja'] }), null);
  // 每個語言都轉得到（加了新語言卻忘了改轉址的程式，這裡會擋）
  for (const L of LOCALES) assert.equal(runRedirect({ langs: [L.hreflang] }), L.path, L.id);
});
