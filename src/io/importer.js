// Pagina · 本地文件导入（TXT / Markdown / DOCX）
// 只在浏览器里读取与解析，文件、正文与解析结果都不会离开本机。
import { parseMarkdown } from './parse-md.js';

export const IMPORT_ACCEPT =
  '.txt,.md,.markdown,.docx,text/plain,text/markdown,' +
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const MAX_BYTES = 24 * 1024 * 1024;
const SUPPORTED = new Set(['txt', 'md', 'markdown', 'docx']);

const extOf = (name = '') => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
const baseTitle = (name = '') =>
  name.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').trim();

function kindOf(file) {
  const ext = extOf(file?.name);
  if (ext === 'doc') throw new Error('暂不支持旧版 .doc，请在 Word 里另存为 .docx 后再导入。');
  if (SUPPORTED.has(ext)) return ext === 'markdown' ? 'md' : ext;
  if (!ext && file?.type === 'text/plain') return 'txt';
  if (!ext && file?.type === 'text/markdown') return 'md';
  throw new Error('不支持该文件格式，仅支持 TXT / Markdown / DOCX。');
}

function normalizeText(text) {
  return String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

async function readTextFile(file) {
  const buf = await file.arrayBuffer();
  try {
    return normalizeText(new TextDecoder('utf-8', { fatal: true }).decode(buf));
  } catch {
    // 中文 TXT 常见 GBK / GB18030 编码；UTF-8 解不开时再试一次。
    try {
      return normalizeText(new TextDecoder('gb18030').decode(buf));
    } catch {
      return normalizeText(new TextDecoder('utf-8').decode(buf));
    }
  }
}

/** 结构化块 → 可编辑的纯文本（`#` 标记标题，缩进用全角空格保留）。 */
export function blocksToText(blocks) {
  return blocks
    .map((b) => {
      const text = String(b.text || '').replace(/\s*\n\s*/g, ' ').trim();
      if (!text) return '';
      if (b.type === 'heading') return `# ${text}`;
      return `${b.indent ? '\u3000\u3000' : ''}${text}`;
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * @param {File} file
 * @returns {Promise<{text:string, meta:{title:string,author:string}, source:string, fileName:string}>}
 */
export async function importFile(file) {
  if (!file) throw new Error('没有选择文件。');
  if (file.size > MAX_BYTES) throw new Error('文件超过 24 MB，请拆分后再导入。');
  const kind = kindOf(file);
  const fileName = file.name || '未命名文件';

  if (kind === 'docx') {
    const { parseDocx } = await import('./parse-docx.js');
    const { blocks, meta } = await parseDocx(file);
    const text = blocksToText(blocks);
    if (!text.trim()) throw new Error('DOCX 里没有可排版的文字。');
    return {
      text,
      meta: { title: meta.title || baseTitle(fileName), author: meta.author || '' },
      source: 'docx',
      fileName,
    };
  }

  const raw = await readTextFile(file);
  if (!raw.trim()) throw new Error('文件里没有可排版的文字。');

  if (kind === 'md') {
    const { blocks, meta } = parseMarkdown(raw);
    const text = blocksToText(blocks);
    if (!text.trim()) throw new Error('Markdown 里没有可排版的正文。');
    return {
      text,
      meta: { title: meta.title || baseTitle(fileName), author: meta.author || '' },
      source: 'md',
      fileName,
    };
  }

  return {
    text: raw,
    meta: { title: baseTitle(fileName), author: '' },
    source: 'txt',
    fileName,
  };
}
