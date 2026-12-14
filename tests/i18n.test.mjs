// 多語言的檢查：每個語言的句子有沒有翻齊、留空的名字對不對得上、程式用到的鍵是不是都在、語言怎麼挑。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createI18n, detectLocale, matchLocale, placeholders, SOURCE } from '../src/i18n/core.js';
import zhHant from '../src/i18n/locales/zh-Hant.js';
import en from '../src/i18n/locales/en.js';
import ja from '../src/i18n/locales/ja.js';
import { SPECIES, STAGES } from '../src/tree/species.js';
import { STEPS } from '../src/game/guide.js';

const MESSAGES = { 'zh-Hant': zhHant, en, ja };
const src = MESSAGES[SOURCE];
const baseOf = (key) => key.replace(/\.touch$/, '');
const isTouch = (key) => key.endsWith('.touch');
const others = Object.keys(MESSAGES).filter((l) => l !== SOURCE);

for (const loc of others) {
  const msgs = MESSAGES[loc];
  test(`${loc}：原文有的句子都翻了，也沒有多出原文沒有的`, () => {
    const missing = Object.keys(src).filter((k) => !isTouch(k) && msgs[k] === undefined);
    assert.deepEqual(missing, [], `缺：${missing.join('、')}`);
    // 多出來的只能是 .touch（觸控裝置上換個講法），而且原本那句要存在
    const extra = Object.keys(msgs).filter((k) => src[baseOf(k)] === undefined);
    assert.deepEqual(extra, [], `多：${extra.join('、')}`);
  });
  test(`${loc}：每一句留空的名字跟原文一樣`, () => {
    for (const [k, v] of Object.entries(msgs)) {
      assert.deepEqual(placeholders(v), placeholders(src[baseOf(k)]), `${k} 的 {…} 跟原文對不上`);
    }
  });
}

test('每個語言：沒有空句子；.touch 的講法留空的名字跟原本那句一樣；單複數照那個語言的規則寫齊', () => {
  for (const [loc, msgs] of Object.entries(MESSAGES)) {
    const cats = new Intl.PluralRules(loc).resolvedOptions().pluralCategories;
    for (const [k, v] of Object.entries(msgs)) {
      const texts = typeof v === 'string' ? [v] : Object.values(v);
      for (const s of texts) assert.ok(typeof s === 'string' && s.trim().length > 0, `${loc} ${k} 是空的`);
      if (isTouch(k)) {
        assert.ok(msgs[baseOf(k)] !== undefined, `${loc} ${k} 沒有原本那句`);
        assert.deepEqual(placeholders(v), placeholders(msgs[baseOf(k)]), `${loc} ${k}`);
      }
      if (typeof v === 'object') {
        assert.ok('other' in v, `${loc} ${k} 少 other`);
        for (const form of Object.keys(v)) assert.ok(cats.includes(form), `${loc} ${k} 的 ${form} 不是這個語言的單複數類別`);
        for (const c of cats) if (c !== 'other' && loc === 'en') assert.ok(c in v, `${loc} ${k} 少 ${c}`);
      }
    }
  }
});

test('程式與網頁用到的鍵都在原文裡，原文裡也沒有沒人用的句子', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const files = [path.join(root, 'index.html'), path.join(root, 'tools', 'build-i18n.mjs')];      // 建置腳本會用到標題、描述、分享圖說明
  const walk = (dir) => { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) { if (f.name !== 'locales') walk(p); } else if (f.name.endsWith('.js')) files.push(p); } };
  walk(path.join(root, 'src'));
  const used = new Set();
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/\bt\('([\w.]+)'/g)) used.add(m[1]);                 // t('鍵')
    for (const m of text.matchAll(/\bkey: \([^)]*\) => ([^\n]+)/g)) for (const k of m[1].matchAll(/'([\w.]+)'/g)) used.add(k[1]);     // 提示每一則的 key
    if (!f.endsWith('.html')) continue;      // data-i18n 只有網頁上有（JS 的註解裡會提到這兩個字，不算）
    for (const m of text.matchAll(/data-i18n="([\w.]+)"/g)) used.add(m[1]);
    for (const m of text.matchAll(/data-i18n-attr="([^"]+)"/g)) for (const pair of m[1].split(';')) used.add(pair.split(':')[1].trim());
  }
  // 鍵是拼出來的那幾組：樹種、成長期
  for (const { id } of SPECIES) { used.add(`species.${id}`); used.add(`speciesIn.${id}`); }
  for (const id of STAGES) used.add(`stage.${id}`);
  const notFound = [...used].filter((k) => src[k] === undefined);
  assert.deepEqual(notFound, [], `程式用到、原文沒有：${notFound.join('、')}`);
  const unused = Object.keys(src).filter((k) => !isTouch(k) && !used.has(k));
  assert.deepEqual(unused, [], `原文有、沒人用：${unused.join('、')}`);
});

test('提示的每一則在各種狀況下要的句子都存在', () => {
  const base = { fresh: false, sproutFor: 0, treeCount: 1, maxTrees: 8, planting: false, drags: 0, zooms: 0, plants: 0, focusActs: 0, speedActs: 0 };
  for (const st of STEPS) {
    for (const s of [base, { ...base, fresh: true }, { ...base, fresh: true, sproutFor: 3 }, { ...base, sproutFor: 30 }]) {
      assert.ok(src[st.key(s)] !== undefined, `${st.id} → ${st.key(s)}`);
    }
  }
});

test('瀏覽器的語言對到我們有的語言', () => {
  const av = ['zh-Hant', 'en', 'ja'];
  assert.equal(matchLocale('zh-TW', av), 'zh-Hant');
  assert.equal(matchLocale('zh-Hant-HK', av), 'zh-Hant');
  assert.equal(matchLocale('zh_TW', av), 'zh-Hant');
  assert.equal(matchLocale('zh-CN', av), 'zh-Hant', '還沒有簡體，先給繁體');
  assert.equal(matchLocale('en-GB', av), 'en');
  assert.equal(matchLocale('EN', av), 'en');
  assert.equal(matchLocale('ja-JP', av), 'ja');
  assert.equal(matchLocale('fr-FR', av), null);
  assert.equal(matchLocale('', av), null);
  assert.equal(matchLocale(null, av), null);
  // 哪天加了簡體，簡體地區就該拿到簡體，繁體地區照舊
  const av2 = [...av, 'zh-Hans'];
  assert.equal(matchLocale('zh-CN', av2), 'zh-Hans');
  assert.equal(matchLocale('zh', av2), 'zh-Hans');
  assert.equal(matchLocale('zh-Hans-TW', av2), 'zh-Hans');
  assert.equal(matchLocale('zh-HK', av2), 'zh-Hant');
});

test('開場的語言：?lang= > 網址的路徑 > 上次選的 > 瀏覽器的順序 > 英文', () => {
  const available = ['zh-Hant', 'en', 'ja'];
  assert.equal(detectLocale({ query: 'ja', stored: 'en', langs: ['zh-TW'], available }), 'ja');
  assert.equal(detectLocale({ query: null, stored: 'en', langs: ['zh-TW'], available }), 'en');
  assert.equal(detectLocale({ query: null, path: 'ja', stored: 'en', langs: ['zh-TW'], available }), 'ja', '網址的路徑（/ja/）比上次選的優先');
  assert.equal(detectLocale({ query: 'en', path: 'ja', stored: null, langs: [], available }), 'en', '?lang= 又比路徑優先');
  assert.equal(detectLocale({ query: 'xx', stored: null, langs: ['fr-FR', 'zh-TW', 'en'], available }), 'zh-Hant', '網址給了沒有的語言就往下找');
  assert.equal(detectLocale({ langs: ['fr-FR', 'de'], available }), 'en', '都對不到給英文');
  assert.equal(detectLocale({ langs: [], available }), 'en');
});

test('t()：填空、數字照語言寫、單複數、觸控的講法、缺句子退回原文', () => {
  const warn = [];
  const i = createI18n({
    messages: {
      'zh-Hant': { hi: '你好，{name}', n: '{n} 棵', trees: { other: '{count} 棵樹' }, tap: '點一下', 'tap.touch': '碰一下', only: '只有中文' },
      en: { hi: 'Hi, {name}', n: '{n} trees', trees: { one: '{count} tree', other: '{count} trees' }, tap: 'Click', 'tap.touch': 'Tap' },
    },
    onMissing: (kind, what) => warn.push(`${kind}:${what}`),
  });
  assert.equal(i.locale, 'zh-Hant');
  assert.equal(i.t('hi', { name: '樟樹' }), '你好，樟樹');
  assert.equal(i.t('trees', { count: 3 }), '3 棵樹');
  let heard = null;
  i.onChange((l) => { heard = l; });
  assert.equal(i.setLocale('en'), true);
  assert.equal(heard, 'en');
  assert.equal(i.setLocale('en'), false, '同一個語言不重複通知');
  assert.equal(i.setLocale('xx'), false, '沒有的語言不換');
  assert.equal(i.t('trees', { count: 1 }), '1 tree');
  assert.equal(i.t('trees', { count: 2 }), '2 trees');
  assert.equal(i.t('n', { n: 12345 }), '12,345 trees', '數字照語言加千分位');
  assert.equal(i.num(1.25, { maximumFractionDigits: 1 }), '1.3');
  assert.equal(i.t('tap'), 'Click');
  i.setVariant('touch');
  assert.equal(i.t('tap'), 'Tap');
  assert.equal(i.t('hi', { name: 'x' }), 'Hi, x', '沒有觸控講法的照原本那句');
  i.setVariant(null);
  assert.equal(i.t('only'), '只有中文', '英文缺這句，退回原文');
  assert.equal(i.t('nope'), 'nope', '連原文都沒有就把鍵印出來');
  assert.equal(i.t('hi'), 'Hi, {name}', '沒給要填的字就原樣留著');
  assert.deepEqual(warn, ['key:only', 'key:nope', 'param:hi:name']);
});
