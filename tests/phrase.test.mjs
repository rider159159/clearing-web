// 換行用的斷句：中日文照標點切，切完要拼得回原句；英文不切。
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitPhrases } from '../src/ui/phrase.js';
import zhHant from '../src/i18n/locales/zh-Hant.js';
import en from '../src/i18n/locales/en.js';
import ja from '../src/i18n/locales/ja.js';

test('中文照標點切，引號跟著前面那段', () => {
  assert.deepEqual(splitPhrases('空地還很空。選一種樹，再點空地種下去。'), ['空地還很空。', '選一種樹，', '再點空地種下去。']);
  assert.deepEqual(splitPhrases('點任何一棵樹可以靠近看，按「全景」退後看整片空地。'), ['點任何一棵樹可以靠近看，', '按「全景」退後看整片空地。']);
  assert.deepEqual(splitPhrases('他說「好。」然後走了'), ['他說「好。」', '然後走了']);
});
test('日文照「、」「。」切；英文不切', () => {
  assert.deepEqual(splitPhrases('芽が出ました。ドラッグすると、まわりを眺められます。'), ['芽が出ました。', 'ドラッグすると、', 'まわりを眺められます。']);
  assert.deepEqual(splitPhrases('Drag to walk around it. Scroll to zoom.'), ['Drag to walk around it. Scroll to zoom.']);
  assert.deepEqual(splitPhrases(''), ['']);
  assert.deepEqual(splitPhrases('，開頭就是標點'), ['，開頭就是標點'], '拼不回原句就不切');
});
test('三個語言的每一句切完都拼得回原句', () => {
  for (const msgs of [zhHant, en, ja]) {
    for (const v of Object.values(msgs)) {
      for (const s of typeof v === 'string' ? [v] : Object.values(v)) assert.equal(splitPhrases(s).join(''), s);
    }
  }
});
