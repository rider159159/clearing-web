// 各語言的基本資料（不碰網頁，node 裡的建置腳本也會用）。
// 每個語言有自己固定的網址：搜尋引擎看到的 /en/ 一定是英文、/ja/ 一定是日文。
// 網址根目錄 / 只負責挑語言、轉過去（見 index.html 最上面那段，與 tests/seo.test.mjs）。
export const LOCALES = [
  // name 用那個語言自己的寫法，看不懂目前語言的人也認得出來
  { id: 'zh-Hant', name: '繁體中文', path: '/zh-hant/', hreflang: 'zh-Hant', ogLocale: 'zh_TW' },
  { id: 'en', name: 'English', path: '/en/', hreflang: 'en', ogLocale: 'en_US' },
  { id: 'ja', name: '日本語', path: '/ja/', hreflang: 'ja', ogLocale: 'ja_JP' },
];
// 對不到使用者語言時給哪一頁（hreflang 的 x-default、根目錄轉址的最後一站）
export const FALLBACK = 'en';

export const localeById = (id) => LOCALES.find((l) => l.id === id) ?? null;

// /en/、/ja/whatever → 'en'、'ja'；根目錄或別的路徑 → null
export function localeFromPath(pathname) {
  const first = String(pathname || '').toLowerCase().split('/').filter(Boolean)[0];
  return LOCALES.find((l) => l.path === `/${first}/`)?.id ?? null;
}
