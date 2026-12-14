// 中文、日文沒有空格，瀏覽器換行時哪裡都能斷，常把一句話斷在詞的中間（「選一種／樹」）。
// 這裡照全形標點把句子切成一段一段，每段包成不拆開的小塊，換行就會落在標點後面。
// 英文這類有空格的文字切不出東西，原樣放進去，照平常的方式換行。
const CUT = /[^。！？，、；：]+[。！？，、；：]+[」』）”’]*|[^。！？，、；：]+$/g;

export function splitPhrases(text) {
  const parts = text.match(CUT);
  return parts && parts.join('') === text ? parts : [text];      // 切完拼不回原句就不切
}

export function setPhrased(el, text) {
  const parts = splitPhrases(text);
  if (parts.length < 2) { el.textContent = text; return; }
  el.textContent = '';
  for (const part of parts) {
    const span = document.createElement('span');
    span.className = 'phrase';
    span.textContent = part;
    el.append(span);
  }
}
