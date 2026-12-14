// 流程測試：用本機的 Chrome 真的開網頁、真的用滑鼠點，檢查
//   一、「樹會長」「種得下去」「存檔讀得回來」
//   二、多語言：照瀏覽器的語言開、每個語言有自己的網址、切換、記住、手機寬度不擠爆
//   三、第一次進來的提示：五則照順序出現、做了就收、只出現一次、可以再看一次
// 用法：tools/with-dev.sh 'node tools/flow-test.mjs'
import puppeteer from 'puppeteer-core';

const base = process.env.SHOT_URL || 'http://127.0.0.1:5330/';
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars', '--mute-audio'],
});
const errors = [];
let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => { if (cond) { pass++; console.log(`  ✔ ${name}`); } else { fail++; console.log(`  ✖ ${name} ${extra}`); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 開一個全新的瀏覽器身分（沒有存檔、沒有看過提示），並假裝瀏覽器的語言是 langs
let page, ctx;
async function freshVisitor(langs, { width = 1280, height = 800, touch = false } = {}) {
  await ctx?.close();        // 上一位的分頁關掉，不然好幾個畫面同時在畫，後面量到的張數會偏低
  ctx = await browser.createBrowserContext();
  page = await ctx.newPage();
  await page.setViewport({ width, height, hasTouch: touch, isMobile: touch });
  await page.evaluateOnNewDocument((l) => {
    Object.defineProperty(navigator, 'languages', { get: () => l });
    Object.defineProperty(navigator, 'language', { get: () => l[0] });
  }, langs);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  return page;
}
const ready = () => page.waitForFunction('window.__ready', { timeout: 20000 });
const open = async (query = '') => { await page.goto(base + query, { waitUntil: 'load' }); await ready(); };
const G = (expr) => page.evaluate(`(() => { const g = window.__game; return ${expr}; })()`);
const clickGround = async (x, z) => { const [sx, sy] = await G(`g.screenOf(${x}, 0, ${z})`); await page.mouse.move(sx, sy); await sleep(80); await page.mouse.click(sx, sy); await sleep(250); };
const text = (sel) => page.$eval(sel, (e) => e.textContent.trim());
const hintOn = () => page.$eval('#hint', (e) => (e.classList.contains('on') ? e.textContent : ''));
// 現在亮著的提示泡泡：哪一則、寫什麼、在哪裡
const tipState = () => page.evaluate(() => {
  const e = document.querySelector('.tip');
  if (!e || e.hidden || !e.classList.contains('on') || e.classList.contains('held')) return null;
  const r = e.getBoundingClientRect();
  return { id: window.__game.tipId(), text: e.querySelector('p').textContent, side: e.dataset.side, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
});
const rectOf = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, cx: r.left + r.width / 2 }; });
const waitTip = async (id, ms = 15000) => { try { await page.waitForFunction((want) => { const e = document.querySelector('.tip'); return e && !e.hidden && e.classList.contains('on') && !e.classList.contains('held') && window.__game.tipId() === want; }, { timeout: ms }, id); await sleep(450); return true; } catch { return false; } };
const waitNoTip = async (ms = 3000) => { try { await page.waitForFunction(() => { const e = document.querySelector('.tip'); return !e || e.hidden || !e.classList.contains('on'); }, { timeout: ms }); return true; } catch { return false; } };

// ============ 一、長大、種樹、存檔 ============
console.log('\n一、長大、種樹、存檔');
await freshVisitor(['zh-TW', 'zh', 'en']);
await open();
await G('g.guide.skipAll()');        // 這一段不看提示（提示在第三段測），當成看過的人
await G('g.wipe()');
await open();
ok(await G('g.trees.length') === 1, '全新開始只有一棵');
ok(await G('g.trees[0].sp') === 'camphor', '第一棵是樟樹');
const t0 = await G('g.trees[0].t');
await sleep(2000);
const t1 = await G('g.trees[0].t');
ok(t1 - t0 > 1.2 && t1 - t0 < 3.5, '1× 兩秒長了大約兩秒', `(${(t1 - t0).toFixed(2)})`);
ok((await hintOn()).includes('樟樹的種子'), '開場有提示');

await page.click('#speed button[data-speed="60"]');
const t2 = await G('g.trees[0].t');
await sleep(2000);
const t3 = await G('g.trees[0].t');
ok(t3 - t2 > 70 && t3 - t2 < 200, '60× 兩秒長了大約兩分鐘', `(${(t3 - t2).toFixed(1)})`);
ok(await G('g.trees[0].view.age') > 0.02, '已經發芽');
const h3 = await G('g.trees[0].view.height');
await page.click('#speed button[data-speed="300"]');
await sleep(2500);
const h4 = await G('g.trees[0].view.height');
ok(h4 > h3 * 1.5, '樹真的長高了', `(${h3.toFixed(2)} → ${h4.toFixed(2)} 公尺)`);
await page.click('#speed button[data-speed="1"]');

await page.click('#species button[data-sp="cherry"]');
ok(await page.$eval('#stage', (e) => e.classList.contains('planting')), '選了樹種進入種樹模式');
ok((await hintOn()).includes('櫻'), '提示寫出要種哪一種');
await sleep(2200);       // 等鏡頭退到全景
ok(await G('g.canPlantAt(5, -2)'), '空地上的位置可以種');
await clickGround(5, -2);
await page.screenshot({ path: 'shots/flow-planted.png' });
ok(await G('g.trees.length') === 2, '點空地種下第二棵');
ok(await G('g.trees[1]?.sp') === 'cherry', '種的是櫻');
ok(Math.hypot((await G('g.trees[1]?.x ?? 99')) - 5, (await G('g.trees[1]?.z ?? 99')) + 2) < 0.6, '種在點的位置', `(${await G('g.trees[1]?.x')}, ${await G('g.trees[1]?.z')})`);
ok(!(await page.$eval('#stage', (e) => e.classList.contains('planting'))), '種完離開種樹模式');
ok(await G('g.cam.focus === g.trees[1]?.id'), '鏡頭靠近看新種的那棵');

await page.click('#species button[data-sp="maple"]');
await sleep(2200);
ok(!(await G('g.canPlantAt(0.5, 0.5)')), '貼著母樹的位置不能種');
{ const [sx, sy] = await G('g.screenOf(0.5, 0, 0.5)'); await page.mouse.move(sx, sy); await sleep(300); await page.screenshot({ path: 'shots/flow-blocked.png' }); }
await clickGround(0.5, 0.5);
ok(await G('g.trees.length') === 2, '點了不能種的位置不會種下去');
await page.keyboard.press('Escape');
ok(!(await page.$eval('#stage', (e) => e.classList.contains('planting'))), 'Esc 取消種樹');

await page.click('#btn-view');
await sleep(2500);
await page.screenshot({ path: 'shots/flow-overview.png' });
{ const [tx, ty] = await G('g.screenOf(g.trees[0].x, g.trees[0].view.height*0.5, g.trees[0].z)'); await page.mouse.click(tx, ty); }
ok(await G('g.cam.focus === g.trees[0].id'), '點樹會靠近看那棵');
await sleep(400);      // 資訊卡每 0.2 秒更新一次
ok(await text('#info-name') === '樟樹', '資訊卡顯示樹名');
await page.click('#btn-view');
ok(await G('g.cam.focus') === null, '全景鈕回到整片空地');

await sleep(4500);
const before = await G('g.trees.map((t) => [t.sp, t.x, t.z, t.seed])');
const tb = await G('g.trees[0].t');
await page.reload({ waitUntil: 'load' });
await ready();
const after = await G('g.trees.map((t) => [t.sp, t.x, t.z, t.seed])');
ok(JSON.stringify(before) === JSON.stringify(after), '重新整理後樹都還在（樹種、位置、種子一樣）');
ok(await G('g.trees[0].t') >= tb - 5, '樹齡有存下來', `(${tb.toFixed(0)} → ${(await G('g.trees[0].t')).toFixed(0)})`);

for (let i = 0; i < 8; i++) await G(`g.plant('oak', ${-12 + i * 3.6}, -11) && 1`);
ok(await G('g.trees.length') === 8, '最多八棵');
ok(await page.$eval('#species button', (e) => e.disabled), '種滿後樹種鈕不能按');

// 重來收在右上的選單裡
ok(await page.$eval('#menu', (e) => e.hidden), '選單平常是收著的');
await page.click('#btn-menu');
ok(!(await page.$eval('#menu', (e) => e.hidden)), '按 ⋯ 打開選單');
await page.keyboard.press('Escape');
ok(await page.$eval('#menu', (e) => e.hidden), 'Esc 收起選單');
await page.click('#btn-menu');
await page.mouse.click(300, 500);
ok(await page.$eval('#menu', (e) => e.hidden), '點選單外面也會收起來');
await page.click('#btn-menu');
await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('#btn-reset')]);
await ready();
await sleep(500);
ok(await G('g.trees.length') === 1, '重來後回到一顆種子');
ok(await G('g.trees[0].t') < 10, '重來後從頭長');

// ============ 二、多語言 ============
console.log('\n二、多語言');
const CJK = /[぀-ヿ㐀-鿿]/;
// 介面上看得到的字（不算語言選單裡各語言自己的名字）
const uiText = () => page.evaluate(() => {
  const out = [document.title, document.querySelector('meta[name="description"]').content];
  const walk = (n) => {
    if (n.nodeType === 3) { out.push(n.textContent); return; }
    if (n.nodeType !== 1 || n.id === 'langs') return;
    for (const a of ['aria-label', 'title']) if (n.getAttribute(a)) out.push(n.getAttribute(a));
    for (const c of n.childNodes) walk(c);
  };
  walk(document.getElementById('ui')); walk(document.getElementById('stage')); walk(document.getElementById('fail'));
  return out.join(' | ');
});

await freshVisitor(['en-US', 'en']);
await open();
ok(await page.$eval('html', (e) => e.lang) === 'en', '瀏覽器是英文 → 開場就是英文');
ok(await page.evaluate(() => location.pathname) === '/en/', '根目錄轉到 /en/', `(${await page.evaluate(() => location.href)})`);
ok((await page.title()).startsWith('Clearing'), '分頁標題是英文', `(${await page.title()})`);
ok(await text('#species button[data-sp="camphor"]') === 'Camphor', '樹種鈕是英文');
await sleep(3200);
ok((await hintOn()).includes('No need to watch it'), '開場那句是英文', `(${await hintOn()})`);
ok(await text('#info-name') === 'Camphor' && await text('#info-stage') === 'Seed', '資訊卡是英文', `(${await text('#info-name')}／${await text('#info-stage')})`);
ok(/^Sprouts in (1\d|2[0-3]) s$/.test(await text('#info-detail')), '種子階段寫的是「再幾秒發芽」，不是離長成的兩小時', `(${await text('#info-detail')})`);
await page.click('#species button[data-sp="oak"]');
ok((await hintOn()) === 'Click open ground to plant the oak there (Esc to cancel)', '種樹的提示：樹名放進句子裡是小寫', `(${await hintOn()})`);
ok(!CJK.test(await uiText()), '英文介面裡沒有漏翻的中文', `(${(await uiText()).match(new RegExp(`.{0,12}${CJK.source}.{0,12}`))?.[0]})`);
await page.keyboard.press('Escape');
await G('g.plant("cherry", 6, -3) && 1');
await page.click('#btn-view');
await sleep(400);
ok(await text('#info-stage') === '2 trees', '兩棵樹是複數', `(${await text('#info-stage')})`);
await page.screenshot({ path: 'shots/flow-en.png' });

// 切到日文：整個介面當場換掉，不用重新整理
await page.click('#btn-menu');
ok(await page.$eval('#langs [data-lang="en"]', (e) => e.getAttribute('aria-checked')) === 'true', '選單標出現在的語言');
ok((await page.$$eval('#langs button', (bs) => bs.map((b) => b.textContent))).join('／') === '繁體中文／English／日本語', '語言用各自的寫法列出來');
await page.screenshot({ path: 'shots/flow-menu.png' });
await page.click('#langs [data-lang="ja"]');
ok(await page.$eval('html', (e) => e.lang) === 'ja', '選日文 → 換成日文');
ok(await page.evaluate(() => location.pathname) === '/ja/', '網址跟著換成 /ja/', `(${await page.evaluate(() => location.href)})`);
ok(await page.title() === 'Clearing — ウェブ試作：木を一本植えて、育つのを眺める', '分頁標題跟著換');
ok(await text('#species button[data-sp="camphor"]') === 'クスノキ', '樹種鈕當場換成日文');
ok(await text('#info-stage') === '木 2 本', '資訊卡當場換成日文', `(${await text('#info-stage')})`);
ok(await page.$eval('#menu', (e) => e.hidden), '選完語言選單收起來');
ok(await page.evaluate(() => localStorage.getItem('clearing-web.lang')) === 'ja', '選的語言有記下來');
ok(await page.evaluate(() => getComputedStyle(document.body).fontFamily.includes('Hiragino')), '日文換用日文字型');
await page.reload({ waitUntil: 'load' });
await ready();
ok(await page.$eval('html', (e) => e.lang) === 'ja', '重新整理還是日文（瀏覽器是英文也一樣）');
await page.screenshot({ path: 'shots/flow-ja.png' });

await open('?lang=zh-Hant');
ok(await page.$eval('html', (e) => e.lang) === 'zh-Hant' && await text('#btn-view') === '全景', '網址帶 ?lang=zh-Hant → 這一次用繁中');
ok(await page.evaluate(() => localStorage.getItem('clearing-web.lang')) === 'ja', '網址指定的語言不會蓋掉自己選的');
await open('en/');
ok(await page.$eval('html', (e) => e.lang) === 'en', '直接開 /en/ → 英文（就算上次選的是日文）');
await open();
ok(await page.evaluate(() => location.pathname) === '/ja/', '開根目錄 → 轉到上次選的 /ja/');

await freshVisitor(['fr-FR', 'ja-JP', 'en']);
await open();
ok(await page.$eval('html', (e) => e.lang) === 'ja', '瀏覽器是法文、第二順位日文 → 給日文');
await freshVisitor(['de-DE']);
await open();
ok(await page.$eval('html', (e) => e.lang) === 'en', '瀏覽器的語言都沒有 → 給英文');
await freshVisitor(['en-US']);
await open('ja/');
ok(await page.$eval('html', (e) => e.lang) === 'ja' && await text('#btn-view') === '全景', '英文瀏覽器直接開 /ja/ → 日文（搜尋結果點進來看到的跟搜尋引擎看到的一樣）');
ok(await page.evaluate(() => localStorage.getItem('clearing-web.lang')) === null, '只是開了 /ja/，不算自己選的');

// 手機寬度：字比較長的語言也不能把畫面擠爆
for (const lang of ['en', 'ja', 'zh-Hant']) {
  await freshVisitor([lang], { width: 390, height: 844, touch: true });
  await open();
  await sleep(600);
  const box = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const brand = r('.brand'), right = r('.top-right'), dock = r('.dock'), info = r('#info');
    return { scrollW: document.documentElement.scrollWidth, w: innerWidth, h: innerHeight, brandRight: brand.right, rightLeft: right.left, rightRight: right.right, dockLeft: dock.left, dockRight: dock.right, dockBottom: dock.bottom, dockTop: dock.top, infoBottom: info.bottom };
  });
  ok(box.scrollW <= box.w && box.rightRight <= box.w + 0.5 && box.brandRight <= box.rightLeft && box.dockLeft >= 0 && box.dockRight <= box.w + 0.5 && box.dockBottom <= box.h + 0.5,
    `手機寬度（390）${lang}：上面一排不重疊、下面的樹種鈕沒超出畫面`, JSON.stringify(box));
  ok(box.dockTop - box.infoBottom > 300, `手機寬度 ${lang}：中間留給樹的空間夠`, `(${Math.round(box.dockTop - box.infoBottom)} px)`);
  if (lang === 'en') {
    await page.tap('#species button[data-sp="maple"]');
    ok((await hintOn()) === 'Tap open ground to plant the maple there', '觸控裝置上講「tap」、不提 Esc', `(${await hintOn()})`);
  }
  await page.screenshot({ path: `shots/flow-mobile-${lang}.png` });
}

// ============ 三、第一次進來的提示 ============
console.log('\n三、第一次進來的提示');
await freshVisitor(['zh-TW']);
await open();
ok((await hintOn()) === '' && !(await tipState()), '一打開先不講話');
await sleep(3200);
ok((await hintOn()).includes('不用盯著它') && (await hintOn()).includes('樟樹的種子'), '約 3 秒冒出開場那句', `(${await hintOn()})`);
ok(await page.$eval('#hint', (e) => getComputedStyle(e).pointerEvents) === 'none', '開場那句不擋滑鼠');
await page.screenshot({ path: 'shots/flow-guide-1-open.png' });
ok(!(await tipState()), '芽還沒出來，不講別的');
await sleep(5500);
await G('g.setT(30)');          // 等不了 23 秒，直接把樹撥到剛發芽
ok(await waitTip('look', 8000), '開場那句淡掉、芽冒出來 → 講怎麼繞著看');
{
  const tip = await tipState();
  ok(tip?.text.startsWith('發芽了'), '句子帶「發芽了」', `(${tip?.text})`);
  const [sx, sy] = await G('g.screenOf(g.trees[0].x, g.trees[0].view.topY, g.trees[0].z)');
  ok(tip && Math.abs((tip.left + tip.right) / 2 - sx) < 60 && tip.bottom < sy && sy - tip.bottom < 40, '泡泡貼在芽的上方', `(芽 ${sx.toFixed(0)},${sy.toFixed(0)}；泡泡 ${JSON.stringify(tip)})`);
  ok((await hintOn()) === '', '一次只有一則：開場那句已經收掉');
  await page.screenshot({ path: 'shots/flow-guide-2-look.png' });
}
await page.mouse.move(260, 520); await page.mouse.down(); await page.mouse.move(420, 525, { steps: 6 }); await page.mouse.up();
ok(await waitNoTip(), '拖了一下 → 收掉');
ok((await G('g.guide.seen')).join() === 'open,look', '看過的有記下來', `(${await G('g.guide.seen')})`);

ok(await waitTip('plant', 12000), '隔幾秒 → 講怎麼種樹');
{
  const tip = await tipState(), sp = await rectOf('#species');
  ok(tip && tip.side === 'top' && tip.bottom <= sp.top && sp.top - tip.bottom < 30 && tip.left < sp.cx && tip.right > sp.cx, '泡泡在樹種鈕的正上方', JSON.stringify({ tip, sp }));
  ok(await page.$eval('#species', (e) => e.classList.contains('guide-target')), '樹種鈕有一圈柔光');
  await page.screenshot({ path: 'shots/flow-guide-3-plant.png' });
}
await page.click('#species button[data-sp="cherry"]');
await sleep(500);
ok(!(await tipState()) && await G('g.tipId()') === 'plant', '選了樹種：泡泡讓開（下面那行字接手），還沒算學會');
ok(!(await page.$eval('#species', (e) => e.classList.contains('guide-target'))), '柔光也收掉');
await page.keyboard.press('Escape');
await sleep(500);
ok((await tipState())?.id === 'plant', '沒種就取消 → 泡泡回來');
await page.click('#species button[data-sp="cherry"]');
await sleep(2200);
await clickGround(5, -2);
ok(await G('g.trees.length') === 2 && await waitNoTip(), '種下去 → 收掉');

ok(await waitTip('focus', 10000), '隔幾秒 → 講點樹跟全景');
{
  const tip = await tipState(), bv = await rectOf('#btn-view');
  ok(tip && tip.bottom <= bv.top && tip.right <= 1280 && tip.left >= 0, '泡泡在「全景」上方，沒有超出畫面', JSON.stringify({ tip, bv }));
  await page.screenshot({ path: 'shots/flow-guide-4-focus.png' });
}
await page.click('#btn-view');
ok(await waitNoTip(), '按了全景 → 收掉');

ok(await waitTip('speed', 13000), '隔幾秒 → 講時間可以調快');
{
  const tip = await tipState(), sg = await rectOf('#speed');
  ok(tip && tip.side === 'bottom' && tip.top >= sg.bottom && tip.text.includes('2 小時'), '泡泡在時間鈕的下方，寫出要 2 小時', JSON.stringify({ tip, sg }));
  await page.screenshot({ path: 'shots/flow-guide-5-speed.png' });
}
await page.click('.tip-x');
ok(await waitNoTip(), '按 × → 收掉');
ok(await G('g.guide.finished'), '五則都看完了');
ok(await page.evaluate(() => localStorage.getItem('clearing-web.guide.v1')) === '["open","look","plant","focus","speed"]', '看過的存在瀏覽器裡');

await sleep(4200);       // 等存檔
await page.reload({ waitUntil: 'load' });
await ready();
await sleep(4000);
ok(!(await tipState()) && (await hintOn()) === '', '重新整理：看過的不再出現');

// 再看一次提示；提示亮著時換語言，句子跟著換
await page.click('#btn-menu');
await page.click('#btn-guide');
await sleep(1200);
ok((await hintOn()) === '這片空地開著才會長，關掉就停。不用盯著它。', '選單的「再看一次提示」→ 從頭來（不提種子的那句）', `(${await hintOn()})`);
ok(await waitTip('look', 14000), '自己做過的也照講');
ok((await tipState()).text.startsWith('按住拖曳'), '不是剛發芽，就不說「發芽了」', `(${(await tipState())?.text})`);
await G('g.setLocale("en")');
await sleep(200);
ok((await tipState()).text === 'Drag to walk around it. Scroll to zoom.', '提示亮著時換語言，句子跟著換', `(${(await tipState())?.text})`);
ok(await page.$eval('.tip-x', (e) => e.getAttribute('aria-label')) === 'Dismiss tip', '× 的說明也換');
await page.screenshot({ path: 'shots/flow-guide-en.png' });

// 截圖、看效果用的網址不出提示
await freshVisitor(['zh-TW']);
await open('?demo=0.5');
await sleep(4000);
ok(!(await tipState()) && (await hintOn()) === '', '?demo 的網址不出提示');

// 手機：泡泡不能超出畫面，講法換成觸控的
await freshVisitor(['zh-TW'], { width: 390, height: 844, touch: true });
await open();
await sleep(9500);
await G('g.setT(30)');
ok(await waitTip('look', 8000), '手機：講怎麼繞著看');
{
  const tip = await tipState();
  ok(tip.text.includes('兩指') && !tip.text.includes('滾輪'), '手機上講兩指、不講滾輪', `(${tip.text})`);
  ok(tip.left >= 0 && tip.right <= 390, '手機：泡泡沒有超出畫面', JSON.stringify(tip));
  await page.screenshot({ path: 'shots/flow-guide-mobile-look.png' });
}
await page.click('.tip-x');
ok(await waitTip('plant', 12000), '手機：講怎麼種樹');
{
  const tip = await tipState(), sp = await rectOf('#species');
  ok(tip.left >= 0 && tip.right <= 390 && tip.bottom <= sp.top, '手機：泡泡在樹種鈕上方、沒有超出畫面', JSON.stringify({ tip, sp }));
  await page.screenshot({ path: 'shots/flow-guide-mobile-plant.png' });
}

// ============ 四、效能 ============
console.log('\n四、效能');
await freshVisitor(['zh-TW']);
await open('?demo=1&fresh=1');
await sleep(1500);
const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s > 2000) res(n / 2); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
console.log(`  ・六棵長滿的樹，1280×800：每秒 ${fps.toFixed(0)} 張`);

ok(errors.length === 0, '沒有錯誤訊息', errors.slice(0, 3).join(' | '));
console.log(`\n${pass} 過、${fail} 沒過`);
await browser.close();
process.exit(fail ? 1 : 0);
