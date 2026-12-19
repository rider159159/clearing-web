# 林隙 Clearing — 網頁版

在一片林間空地種下一顆種子，開著分頁，看它慢慢長成一棵大樹。

### ▶ [線上玩：clearing.rydercloud.cc](https://clearing.rydercloud.cc/zh-hant/)

[繁體中文](https://clearing.rydercloud.cc/zh-hant/) · [English](https://clearing.rydercloud.cc/en/) · [日本語](https://clearing.rydercloud.cc/ja/)

[![晨霧裡的林間空地，中間一棵大樹，左邊楓樹、右邊開花的櫻樹（點圖直接開來玩）](public/og.jpg)](https://clearing.rydercloud.cc/zh-hant/)

## 這是什麼

林隙是一款「開著就會長」的放置型種樹遊戲。這個 repo 是網頁版的試作，目前有兩個功能：看一棵樹長大，以及自己挑位置再種幾棵。

- 一打開，空地中間就有一顆樟樹種子。大約 23 秒發芽，30 分鐘長成小樹，1 小時長成成樹，2 小時長成母樹。
- 頁面開著才會長：分頁切到背景照樣長，關掉就停。進度存在瀏覽器的 localStorage。
- 有六種樹可以種，分別是樟、櫻、台灣欒樹、楓、橡、柑橘，一片空地最多八棵。
- 每棵樹都是當場長出來的 3D 模型，不是事先做好的圖片。同一顆種子每次都長成同一棵樹，不同的種子長成不同的樹。
- 介面有繁體中文、英文、日文三種語言。第一次進來的人，會在操作的當下看到小提示，一共五則。

| 想做什麼 | 滑鼠 | 觸控 |
| ------ | ------ | ------ |
| 繞著樹看 | 拖曳 | 單指拖曳 |
| 拉近拉遠 | 滾輪 | 兩指縮放 |
| 種一棵樹 | 先在下方選樹種，再點空地 | 同左 |
| 靠近看某一棵／退回整片空地 | 點那棵樹／按「全景」 | 同左 |
| 快轉時間（試玩用） | 右上角「時間」的 1×～300× | 同左 |
| 換語言、再看一次提示、重來 | 右上角「⋯」 | 同左 |

## 用了什麼技術

| 部分 | 用什麼 |
| ------ | ------ |
| 程式 | JavaScript（ES modules），沒有用前端框架；介面是一般的 HTML＋CSS |
| 3D 畫面 | [three.js](https://threejs.org/) 0.187＋WebGL2；樹、草、地面、遠景、後製大多是自己寫的 GLSL 著色器 |
| 打包 | [Vite](https://vite.dev/) 8 |
| 多語言 | 自己寫的小模組，單複數與數字格式交給瀏覽器內建的 `Intl` |
| SEO | 打包的最後一步，用 Node 腳本替每個語言產生一份靜態 HTML |
| 測試 | Node 內建的 `node:test`；瀏覽器裡的測試用 puppeteer-core 操作本機的 Chrome |
| 部署 | Cloudflare Workers 的靜態資源（Static Assets），綁自訂網域 |

執行時只依賴 three.js 一個套件。

### 樹是怎麼長出來的

- **骨架在種下時一次決定**（`src/tree/skeleton.js`）。用固定種子的亂數（mulberry32）決定每根枝在幾歲長出來、要長多久、最後多長多粗，也決定每片葉幾歲冒出來。之後樹只會變長、變粗、長出新枝新葉，已經長出來的部分不會移動。這一層是純 JavaScript，不碰 WebGL，所以可以直接在 Node 裡測試。
- **枝幹**（`src/tree/treeView.js`）：只有年齡改變時才重新排頂點，而且只排已經長出來的那一段。小苗的時候幾乎不花時間。
- **葉子**用 instancing 畫成很多小方片。每片葉的出生年齡寫在頂點資料裡，展開和落葉都由著色器照目前的樹齡算，所以樹長大時不用重新上傳資料。每個方片畫的是一小枝六七片小葉，一萬多個方片看起來就像八九萬片葉子。櫻花這類會開花的樹，花也是同樣的畫法。
- **風**：樹、草、空氣裡的光塵共用同一組風向與陣風，整片空地才會一起搖。

### 光與畫面

- **光量體**（`src/scene/lightVolume.js`）：把空地切成一格一格的 3D 貼圖，記下每一格有多少枝葉，再順著太陽的方向往下累加，就知道陽光走到每一格還剩多少。樹冠背光那一側會變暗、地上會有樹影、空氣裡的光塵也有明有暗，這些都查同一張貼圖，不用另外算陰影貼圖（shadow map）。樹長大，影子跟著長大。
- **遠景**（`src/scene/backdrop.js`、`forest.glsl.js`）：一顆包住整個場景的球，用著色器畫出空地四周起霧的樹林。遠景先畫在比較小的畫布上，再模糊成鏡頭散景，看起來就像對焦在自己種的樹上。
- **後製**（`src/gl/pipeline.js`）：泛光（bloom）、暗角與色散、ACES 底片式色調映射，最後加一層顆粒。
- **自動調畫質**：畫面連續掉到每秒約 44 格以下時，就降低渲染解析度（最低一半）；跑得順了再調回來。

### 多語言

- 每個語言有固定的網址：`/zh-hant/`、`/en/`、`/ja/`。根目錄 `/` 只負責挑語言再轉過去，依序看網址上的 `?lang=`、上次在選單選的、瀏覽器的語言，都對不上就給英文。
- 句子放在 `src/i18n/locales/`，一個語言一個檔，內容是「鍵 → 句子」，原文是 `zh-Hant.js`。
  - 句子裡要填值的地方寫 `{名字}`。
  - 有單複數的句子寫成 `{ one, other }`。
  - 觸控裝置要換講法的（例如「滾輪」換成「兩指」），在鍵後面加 `.touch`。
- 在選單換語言時當場換，不用重新整理，網址也會跟著換。
- 中文、日文的提示照標點斷行（`src/ui/phrase.js`），一個詞不會被拆成兩行。
- 要加一個語言：
  1. 複製 `zh-Hant.js` 翻成新語言。
  2. 在 `src/i18n/meta.js` 的 `LOCALES` 加一行。
  3. 在 `src/i18n/messages.js` 加進去。
  4. 在 `index.html` 最上面那段轉址程式的 `paths` 加一個。
  5. 跑 `npm test`，漏翻、多出來的鍵、`{名字}` 對不上的地方，測試會擋下來。
- 日文是 AI 翻的，還沒有請母語使用者看過。

### SEO

- `npm run build` 的最後一步是 `tools/build-i18n.mjs`，替每個語言做一頁 HTML，把以下內容直接寫進去：
  - 標題、描述、頁面上的文字
  - canonical、hreflang
  - 分享卡片（Open Graph、X）
  - 結構化資料（schema.org 的 `WebApplication`）

  搜尋引擎，還有 LINE、Facebook 的分享預覽，不用跑 JavaScript 就讀得到這些內容。同一步也會產生 `sitemap.xml` 和 `robots.txt`。
- 正式網址寫在 `site.config.json` 的 `url`，也可以用環境變數 `SITE_URL` 覆蓋。網址留空時，整站會打包成 `noindex`，`robots.txt` 全部擋掉，也不寫 canonical 和 sitemap。`npm run build:test` 一律打包成這種不給收錄的版本，給測試機用。
- 畫面全是 3D，所以頁面另外放了三樣東西給搜尋引擎和讀螢幕軟體：一個 `<h1>`、一句看不見的描述、`<noscript>` 的說明。瀏覽器開不了 WebGL2 時，畫面上會顯示描述和原因，不會只剩一片黑。
- 分享圖是 `public/og.jpg`（1200×630，圖裡沒有字，三個語言共用）。分享圖和各尺寸的圖示都用 `tools/make-seo-assets.mjs` 從網站畫面直接拍出來。

### 第一次進來的提示

不做教學關卡，也不放一整頁說明。事情發生的當下，在旁邊冒出一則小提示。做了那件事或按 ×，提示就收掉；每一則只出現一次。

| 順序 | 什麼時候出現 | 講什麼 | 怎麼收掉 |
| ------ | ------ | ------ | ------ |
| 1 開場 | 打開約 3 秒 | 種子種下了，開著才會長，不用一直盯著 | 9 秒後自己淡掉 |
| 2 繞著看 | 冒芽的那一刻，貼在芽的上方 | 拖曳繞著看，滾輪或兩指拉近拉遠 | 拖一下或縮放一下 |
| 3 種樹 | 發芽 8 秒後，貼在樹種按鈕上方 | 選一種樹，再點空地種下去 | 種下一棵 |
| 4 點樹／全景 | 有第二棵樹之後 | 點樹靠近看，「全景」退後 | 點一棵樹或按全景 |
| 5 時間 | 上一則收掉 8 秒後 | 長成要 2 小時，想先偷看可以快轉 | 按任何一個倍速 |

自己已經摸到的就不講。例如芽還沒冒出來就先拖過畫面，第 2 則就直接跳過。規則寫在 `src/game/guide.js`，這個檔案不碰畫面，可以直接測試。

## 在本機跑

需要 Node.js 20.19 或 22.12 以上（Vite 8 的要求）。

```bash
npm install
npm run dev        # http://127.0.0.1:5330（會轉到 /zh-hant/、/en/ 或 /ja/）
npm run build      # 打包到 dist/
npm run preview    # 在 http://127.0.0.1:5331 看打包後的結果
```

開發時好用的網址參數（帶 `demo` 或 `t` 的網址不會動到存檔）：

- `?guide=1`：用第一次進來的人的眼光看一次。不讀、也不寫存檔和提示紀錄。`?guide=0` 則關掉提示。
- `?lang=en`（或 `ja`、`zh-Hant`）：這一次用指定的語言，不會蓋掉在選單選過的語言。
- `?demo=0.6`：直接擺一片現成的林子，數字是樹齡（0～1）。加 `&focus=0` 會靠近看第 0 棵。
- `?fresh=1&t=600`：一棵已經長了 600 秒的樹。
- `&ui=0` 隱藏介面。調畫面用的參數有 `&sunAz=`、`&sunEl=`、`&exposure=`、`&fog=`、`&wind=`、`&grass=`。

## 測試

```bash
npm test                                        # 單元測試（不開瀏覽器）
tools/with-dev.sh 'node tools/flow-test.mjs'    # 用本機 Chrome 實際操作一輪，約三分鐘
node tools/seo-check.mjs https://clearing.rydercloud.cc   # 對架起來的網站檢查 SEO
tools/with-dev.sh 'node tools/shot.mjs 檔名 "demo=1&fresh=1&ui=0" 1440 900 2500'   # 截圖到 shots/
```

- `npm test` 測這幾件事：
  - 樹的骨架有沒有守住規則
  - 空地的規則與存檔
  - 每個語言有沒有翻齊
  - 提示的出現順序
  - 每一頁的 SEO head
  - 根目錄挑的語言跟網頁裡挑的是否一致
- `flow-test` 會實際操作一輪：長大、種樹、存檔、重來、換語言、五則提示（桌機與手機），最後量畫面每秒幾格。
- `seo-check` 的項目大致對照 Lighthouse 的 SEO 分類：
  - 狀態碼、標題、描述、canonical、hreflang
  - robots.txt、sitemap、分享圖
  - 字夠不夠大、按鈕夠不夠大
  - 有沒有錯誤訊息

瀏覽器測試用的是 `/Applications/Google Chrome.app`，在其他系統上要改 `tools/*.mjs` 裡的路徑。

## 部署

正式站放在 Cloudflare Workers 的靜態資源上，設定檔是 `wrangler.jsonc`。子網域的 DNS 與憑證由 Cloudflare 自動建立。

```bash
npm run build
npx -y wrangler@4 deploy
```

- 網址：<https://clearing.rydercloud.cc>（開放搜尋引擎收錄）
- `public/_headers`：`/assets/` 底下的檔名帶雜湊值，所以快取一年。
- 最後部署：2026-12-18

## 目錄

| 路徑 | 內容 |
| ------ | ------ |
| `index.html` | 唯一的一頁；最上面是根目錄挑語言的轉址程式 |
| `src/main.js` | 鏡頭、操作、介面、主迴圈 |
| `src/tree/skeleton.js` | 樹的骨架與長法 |
| `src/tree/species.js` | 六種樹的參數 |
| `src/tree/treeView.js` | 把骨架畫成會長大的樹：枝幹、葉子、花 |
| `src/scene/lightVolume.js` | 光量體 |
| `src/scene/atmos.glsl.js` | 整個場景共用的太陽、霧、風 |
| `src/scene/backdrop.js`、`forest.glsl.js` | 空地四周起霧的樹林 |
| `src/scene/ground.js` | 地面、草、光塵、種樹時的游標 |
| `src/gl/pipeline.js` | 畫面管線：遠景散景 → 前景 → 泛光 → 色調映射 → 顆粒 |
| `src/game/grove.js` | 遊戲規則：樹齡怎麼走、哪裡能種、存檔 |
| `src/game/guide.js` | 第一次進來的提示規則 |
| `src/ui/tip.js`、`phrase.js` | 提示泡泡；中日文照標點斷行 |
| `src/i18n/` | 多語言：挑語言、填空、單複數、各語言的句子 |
| `tools/build-i18n.mjs` | 打包的最後一步：每個語言一頁、SEO、sitemap、robots.txt |
| `tools/make-seo-assets.mjs` | 產生分享圖與圖示 |
| `tools/flow-test.mjs`、`seo-check.mjs`、`shot.mjs` | 瀏覽器測試、SEO 檢查、截圖 |
| `tests/` | 單元測試 |
| `site.config.json` | 正式網址 |
| `wrangler.jsonc` | Cloudflare 部署設定 |
