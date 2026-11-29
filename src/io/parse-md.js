// Pagina · Markdown → 结构化内容块
// 只提取结构与文字：标题、段落、列表、引用、表格、代码块；行内强调与链接只留文字。
// 视觉样式一律交给 core/templates.js，不沿用源文件的字体 / 颜色。
// 与粘贴口径一致：一个非空行就是一个段落；空行只作分隔。
import { isChapterTitle } from './parse-txt.js';

const FENCE_RE = /^\s{0,3}(```|~~~)/;
const ATX_RE = /^\s{0,3}(#{1,6})[ \t]+(.*?)\s*#*\s*$/;
const SETEXT_RE = /^\s{0,3}(=+|-+)\s*$/;
const HR_RE = /^\s{0,3}((\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/;
const LIST_RE = /^\s{0,3}([-*+]|\d+[.)])[ \t]+(.*)$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;
const TABLE_SEP_RE = /^\s*\|?[\s:|-]+\|?\s*$/;
const TITLE_LINE_RE = /^\s*(?:作品|书名|标题|小说名|篇名)\s*[：:]\s*(.+)$/;
const AUTHOR_LINE_RE = /^\s*(?:作者|文|著者)\s*[：:]\s*(.+)$/;

const unquote = (s) => s.replace(/^(['"])(.*)\1$/, '$2');
const baseName = (s) => String(s || '').replace(/\.(md|markdown)$/i, '');

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

/** 去掉行内 Markdown / 轻量 HTML，只保留可阅读文字。 */
export function cleanInline(src) {
  let t = String(src);
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  t = t.replace(/<((?:https?|mailto):[^>\s]+)>/gi, '');
  t = t.replace(/\[\^[^\]]+\]/g, '');
  t = t.replace(/`+([^`]*)`+/g, '$1');
  t = t.replace(/<br\s*\/?>/gi, '\n');
  t = t.replace(/(\*\*|__)(.+?)\1/g, '$2');
  t = t.replace(/(\*|_)(.+?)\1/g, '$2');
  t = t.replace(/~~(.+?)~~/g, '$1');
  t = t.replace(/<[^>]*>/g, '');
  t = t.replace(/\\([\\`*{}[\]()#+\-.!_>~|])/g, '$1');
  t = decodeEntities(t);
  // 去掉行内元素（图片 / 链接）后常留下悬空空格，中文标点前不应有空格
  t = t.replace(/[ \t]+([，。！？；：、）」』】》])/g, '$1');
  t = t.replace(/([（「『【《])[ \t]+/g, '$1');
  return t.replace(/[ \t]+$/gm, '').trim();
}

function splitFrontmatter(text) {
  const lines = text.split('\n');
  if (lines[0]?.trim() !== '---') return { meta: {}, lines };
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() !== '---' && lines[i].trim() !== '...') continue;
    const meta = {};
    for (const line of lines.slice(1, i)) {
      const m = line.match(/^([\w-]+)\s*:\s*(.*)$/);
      if (m) meta[m[1].toLowerCase()] = unquote(m[2].trim());
    }
    return { meta, lines: lines.slice(i + 1) };
  }
  return { meta: {}, lines };
}

const pushParagraph = (blocks, text, indent = false) => {
  for (const line of String(text).split('\n')) {
    const t = line.trim();
    if (t) blocks.push({ type: 'para', text: t, indent });
  }
};

function splitTableRow(line) {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return inner.split('|').map((c) => cleanInline(c));
}

/**
 * @param {string} src Markdown 原文
 * @returns {{blocks:object[], meta:{title:string,author:string}, source:'md'}}
 */
export function parseMarkdown(src) {
  const normalized = String(src || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const { meta: front, lines } = splitFrontmatter(normalized);
  const blocks = [];
  let fence = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (FENCE_RE.test(raw)) {
      fence = !fence;
      continue;
    }
    if (fence) {
      if (raw.trim()) blocks.push({ type: 'para', text: raw.replace(/\s+$/, ''), indent: false });
      continue;
    }
    if (!raw.trim()) continue;

    const atx = raw.match(ATX_RE);
    if (atx) {
      const text = cleanInline(atx[2]);
      if (text) blocks.push({ type: 'heading', level: atx[1].length, text });
      continue;
    }

    // Setext：文字行 + 下一行 === / ---。必须在水平线判定之前，否则「---」会被当成一条空线丢掉标题。
    const next = lines[i + 1] ?? '';
    if (!HR_RE.test(raw) && SETEXT_RE.test(next) && !LIST_RE.test(raw)) {
      const text = cleanInline(raw);
      if (text) {
        blocks.push({ type: 'heading', level: next.trim().startsWith('=') ? 1 : 2, text });
        i += 1;
        continue;
      }
    }

    if (HR_RE.test(raw)) continue;

    const quote = raw.match(QUOTE_RE);
    if (quote) {
      pushParagraph(blocks, cleanInline(quote[1]));
      continue;
    }

    const list = raw.match(LIST_RE);
    if (list) {
      const body = cleanInline(list[2]).replace(/^\[[ xX]\]\s*/, '');
      if (!body) continue;
      const ordered = /^\d/.test(list[1]);
      blocks.push({ type: 'para', text: ordered ? `${list[1].replace(/[.)]$/, '.')} ${body}` : `· ${body}`, indent: false });
      continue;
    }

    if (TABLE_ROW_RE.test(raw)) {
      if (TABLE_SEP_RE.test(raw)) continue;
      const cells = splitTableRow(raw).filter(Boolean);
      if (cells.length) blocks.push({ type: 'para', text: cells.join('　'), indent: false });
      continue;
    }

    pushParagraph(blocks, cleanInline(raw));
  }

  const meta = {
    title: String(front.title || front.作品 || front.书名 || '').trim(),
    author: String(front.author || front.作者 || '').trim(),
  };
  const removed = new Set();

  // 唯一的 H1 通常是作品名；章节名（第X章 / 楔子）不抢占作品标题。
  const firstH1 = blocks.find((b) => b.type === 'heading' && (b.level ?? 1) === 1 && !isChapterTitle(b.text));
  if (!meta.title && firstH1) {
    meta.title = firstH1.text;
    removed.add(firstH1);
  } else if (meta.title && firstH1 && firstH1.text === meta.title) {
    // 正文开头重复了一遍作品名，题头区已经会显示，避免首屏出现两次
    removed.add(firstH1);
  }

  for (const b of blocks.slice(0, 12)) {
    if (b.type !== 'para') continue;
    if (!meta.author) {
      const am = b.text.match(AUTHOR_LINE_RE);
      if (am) {
        meta.author = am[1].trim();
        removed.add(b);
        continue;
      }
    }
    if (!meta.title) {
      const tm = b.text.match(TITLE_LINE_RE);
      if (tm) {
        meta.title = tm[1].trim();
        removed.add(b);
      }
    }
  }

  const kept = blocks.filter((b) => !removed.has(b)).map(({ level, ...b }) => b);
  return { blocks: kept, meta, source: 'md' };
}

/** 文件名兜底标题（导入器用）。 */
export const mdFallbackTitle = (fileName) => baseName(fileName).replace(/_+/g, ' ').trim();
