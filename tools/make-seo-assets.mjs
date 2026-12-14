// 產生分享卡片圖（public/og.jpg，1200×630）與各種尺寸的圖示，放進 public/。
// 用法：tools/with-dev.sh 'node tools/make-seo-assets.mjs'（要開發伺服器，分享圖是直接拍網站畫面）
// 分享圖裡沒有字，三個語言共用一張。寫法照「凝」的同名腳本。
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const base = process.env.SHOT_URL || 'http://127.0.0.1:5330/zh-hant/';
const query = process.env.OG_QUERY || 'demo=1&fresh=1&ui=0&n=3&yaw=10';      // 母樹在中間、左楓右櫻；樹的大小與朝向每次隨機，重拍會有點不一樣
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--hide-scrollbars', '--mute-audio'],
});
const page = await browser.newPage();

// 分享卡片：長滿的林子，晨霧＋逆光
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.goto(`${base}?${query}`, { waitUntil: 'load' });
await page.waitForFunction('window.__ready', { timeout: 20000 });
await new Promise((r) => setTimeout(r, 3500));       // 等鏡頭就定位、光量體算完
await page.screenshot({ path: process.env.OG_OUT || 'public/og.jpg', type: 'jpeg', quality: 86 });

// 圖示：把 favicon.svg 畫成 PNG
const svg = fs.readFileSync('public/favicon.svg', 'utf8');
for (const [name, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  // apple-touch-icon 不能有透明角落（iOS 會補成黑色），所以底色鋪滿、圖案縮進來一點
  const pad = Math.round(size * 0.1);
  await page.setContent(`<body style="margin:0;background:#0a120d;display:grid;place-items:center;width:${size}px;height:${size}px">${svg.replace('<svg ', `<svg width="${size - pad * 2}" height="${size - pad * 2}" `)}</body>`);
  await page.screenshot({ path: `public/${name}.png`, omitBackground: false });
}
await browser.close();
console.log('已產生 public/og.jpg、apple-touch-icon.png、icon-192.png、icon-512.png');
