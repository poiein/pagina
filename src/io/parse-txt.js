// Pagina · TXT / 粘贴文本 → 内容块（docs §三 统一文档模型的入口之一）
// 口径（硬要求，见 docs/PRODUCT-SPEC.md「段落口径」）：
// 1. 原文的一个换行符就是一个段落，绝不合并相邻行；空行只作分隔，不生成段落。
// 2. 首行缩进完全跟随原文：该行行首自带空白才缩两字。
// 3. 行首 `#`/`##`/`###` 或「第X章」等常见写法识别为章节标题。
import { SPEC } from '../config.js';

const CHAPTER_RE =
  /^\s*(第\s*[0-9〇零一二三四五六七八九十百千万两]+\s*[章节回卷篇幕折言]|序章|序言|楔子|引子|尾声|终章|后记|番外)(\s|$)/;
const LEAD_BLANK = /^[ \t\u00a0\u3000]+/;
const MD_HEADING_RE = /^(#{1,3})[ \t]+/;
const SENTENCE_END = /[。！？；，、,.!?;:]$/;

/** 判定一行是否为章节标题：短行 + 命中模式，避免正文里的长句被误判。 */
function looksLikeChapter(line) {
  return (
    line.length <= SPEC.chapterMaxChars &&
    !SENTENCE_END.test(line) &&
    CHAPTER_RE.test(line)
  );
}

/** 供 MD / DOCX 导入复用：标题行是否其实是「第X章」这类章节名。 */
export const isChapterTitle = (line) => looksLikeChapter(String(line).trim());

/** @param {string} text 原始粘贴文本 @returns {Array<{type:'heading'|'para', text:string, indent?:boolean}>} */
export function parseBlocks(text) {
  const norm = String(text).replace(/\r\n?/g, '\n');
  const blocks = [];
  for (const raw of norm.split('\n')) {
    if (raw.trim() === '') continue;
    const md = raw.match(MD_HEADING_RE);
    if (md) {
      blocks.push({ type: 'heading', text: raw.slice(md[0].length).trim() });
      continue;
    }
    const body = raw.trim();
    if (looksLikeChapter(body)) blocks.push({ type: 'heading', text: body });
    else blocks.push({ type: 'para', text: body, indent: LEAD_BLANK.test(raw) });
  }
  return blocks;
}
