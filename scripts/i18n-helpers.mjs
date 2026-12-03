// 测试共用的界面语言工具（不是测试本身：scripts/test.mjs 只跑 validate-*.mjs）
// - i18nBlock：从 lib/client.js 切出 `// <i18n>` … `// </i18n>` 之间的字符串表与 t()，
//   供只在 vm 里执行 client.js 片段的测试（snapshot-sync / motion）注入同一套文案；
// - escHtml：与 React 渲染静态 HTML 时的转义一致，用来在 markup 里查找含引号/撇号的英文文案；
// - cjkSnippets：找出 HTML 里残留的中日韩字符（附上下文），用于「英文界面不得残留中文」断言。

export const LOCALES = ['zh', 'en'];

// 中日韩统一表意文字 + 假名 + 谚文 + CJK 标点 + 全角形式
export const CJK_RE = /[　-〿぀-ヿ㐀-䶿一-鿿가-힯＀-￯]/;
const CJK_RUN_RE = /[　-〿぀-ヿ㐀-䶿一-鿿가-힯＀-￯]+/g;

export function i18nBlock(source) {
  const start = source.indexOf('// <i18n>');
  const end = source.indexOf('// </i18n>');
  if (start < 0 || end < 0 || end < start) throw new Error('lib/client.js 缺少 // <i18n> … // </i18n> 标记');
  return source.slice(start, end);
}

export function escHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

// 返回残留 CJK 片段（带前后 40 字符上下文）；allow 中的数据原文（已按 HTML 转义匹配）先剔除
export function cjkSnippets(html, allow = []) {
  let text = String(html);
  for (const item of allow) {
    if (!item) continue;
    text = text.split(String(item)).join('').split(escHtml(item)).join('');
  }
  const out = [];
  for (const m of text.matchAll(CJK_RUN_RE)) {
    out.push(text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' '));
    if (out.length >= 12) break;
  }
  return out;
}
