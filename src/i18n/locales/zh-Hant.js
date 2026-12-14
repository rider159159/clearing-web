// 繁體中文（台灣）——原文。其他語言照這份的鍵翻；鍵的清單由 tests/i18n.test.mjs 把關。
export default {
  'meta.title': '林隙 — 網頁試作：種一棵樹，看它長大',
  'meta.description': '在一片林間空地種下一顆種子，開著分頁，看它慢慢長成一棵大樹。',
  'brand.name': '林隙',
  'brand.sub': '網頁試作',
  'stage.aria': '一片林間空地，中間是你種的樹',
  'fail.webgl': '這個瀏覽器開不了 WebGL2，畫面出不來。換用新版的 Chrome、Safari 或 Edge 試試。',
  'noscript.js': '這個頁面要開啟 JavaScript 才能玩。',
  // 分享卡片圖（public/og.jpg）的文字說明
  'meta.ogAlt': '晨霧裡的林間空地，幾棵長大的樹站在草地上。',

  'speed.label': '時間',
  'speed.aria': '時間快轉',

  'menu.open': '選單',
  'menu.language': '語言',
  'menu.replay': '再看一次提示',
  'menu.reset': '重來',
  'menu.resetTitle': '清掉這片空地，從一顆種子重新開始',
  'reset.confirm': '要清掉這片空地、從一顆種子重新開始嗎？',

  'dock.label': '種樹',
  'dock.overview': '全景',
  'dock.overviewTitle': '退後看整片空地',
  'dock.full': '這片空地最多種 {n} 棵',

  // 樹種：選單與資訊卡上的名字
  'species.camphor': '樟樹',
  'species.cherry': '櫻',
  'species.koelreuteria': '台灣欒樹',
  'species.maple': '楓',
  'species.oak': '橡',
  'species.citrus': '柑橘',
  // 樹種：放在句子中間的寫法（中文跟上面一樣；英文要小寫）
  'speciesIn.camphor': '樟樹',
  'speciesIn.cherry': '櫻',
  'speciesIn.koelreuteria': '台灣欒樹',
  'speciesIn.maple': '楓',
  'speciesIn.oak': '橡',
  'speciesIn.citrus': '柑橘',

  // 成長期
  'stage.seed': '種子',
  'stage.sprout': '芽',
  'stage.seedling': '苗',
  'stage.sapling': '幼樹',
  'stage.young': '小樹',
  'stage.mature': '成樹',
  'stage.mother': '母樹',

  // 左上的資訊卡
  'info.clearing': '這片空地',
  'info.treeCount': { other: '{count} 棵樹' },
  'info.tapTree': '點一棵樹靠近看',
  'info.pickSpecies': '選一種樹，點空地種下',
  'info.sproutIn': '再 {n} 秒發芽',
  'info.detailTree': '樹齡 {age} 年・高 {height}・{left}',
  'unit.cm': '{n} 公分',
  'unit.m': '{n} 公尺',
  'left.done': '長滿了',
  'left.secs': '再 {n} 秒',
  'left.mins': '再 {n} 分鐘',
  'left.hours': '再 {n} 小時',

  // 畫面下方那一行字
  'hint.firstSeed': '一顆{species}的種子種下了。開著它就會長，關掉就停。',
  'hint.planting': '點空地，把{species}種在那裡（Esc 取消）',
  'hint.planting.touch': '點空地，把{species}種在那裡',
  'hint.planted': '{species}的種子種下了。開著它就會長。',

  // 第一次進來的提示（一次一則，做了那件事或按 × 就收掉，每則只出現一次）
  'guide.open': '這片空地開著才會長，關掉就停。不用盯著它。',
  'guide.openFresh': '一顆{species}的種子種下了。這片空地開著才會長，關掉就停。不用盯著它。',
  'guide.look': '按住拖曳可以繞著它看，滾輪拉近拉遠。',
  'guide.look.touch': '用手指拖曳可以繞著它看，兩指開合拉近拉遠。',
  'guide.lookSprout': '發芽了。按住拖曳可以繞著它看，滾輪拉近拉遠。',
  'guide.lookSprout.touch': '發芽了。用手指拖曳可以繞著它看，兩指開合拉近拉遠。',
  'guide.plant': '空地還很空。選一種樹，再點空地種下去。',
  'guide.focus': '點任何一棵樹可以靠近看，按「全景」退後看整片空地。',
  'guide.speed': '一棵樹要開著 {hours} 小時才長成。想先偷看結果，可以把時間調快。',
  'guide.close': '關掉提示',
};
