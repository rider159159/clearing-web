// 用本機的 Chrome 開網頁截圖，給開發時檢查畫面用。
// 用法：node tools/shot.mjs <輸出檔名> "<網址參數>" [寬] [高] [等待毫秒]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const [name = 'shot', query = '', w = '1440', h = '900', wait = '1500'] = process.argv.slice(2);
const base = process.env.SHOT_URL || 'http://127.0.0.1:5330/';
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: [...(process.env.FAKECAM ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${process.env.FAKECAM}`] : []), '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: +w, height: +h, deviceScaleFactor: +(process.env.DPR || 1) });
const logs = [];
page.on('console', (m) => { if (['error', 'warning', 'warn'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(base + (query ? '?' + query : ''), { waitUntil: 'load' });
try { await page.waitForFunction('window.__ready || window.__error', { timeout: 20000 }); } catch { logs.push('等不到 __ready'); }
const err = await page.evaluate('window.__error || null');
if (err) logs.push('啟動失敗：' + err);
if (process.env.EVAL) await page.evaluate(process.env.EVAL);
await new Promise((r) => setTimeout(r, +wait));
fs.mkdirSync('shots', { recursive: true });
const clip = process.env.CLIP ? (([x, y, width, height]) => ({ x, y, width, height }))(process.env.CLIP.split(',').map(Number)) : undefined;
await page.screenshot({ path: `shots/${name}.png`, clip });
if (process.env.FPS) {
  const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 > 2000) res(n / 2); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  console.log('fps', fps);
}
if (logs.length) console.log(logs.slice(0, 30).join('\n'));
console.log(`shots/${name}.png`);
await browser.close();
