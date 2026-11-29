// Pagina · DOCX → 结构化内容块（浏览器本地解析，文件不上传）
// 只取段落文字与基础结构：标题样式、段落、（直接设置的）首行缩进、文档属性里的标题/作者。
// 不还原源文件的字体、字号、颜色与间距——视觉样式全部交给排版模板。
import JSZip from 'jszip';
import { isChapterTitle } from './parse-txt.js';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DC_NS = 'http://purl.org/dc/elements/1.1/';
const CP_NS = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
const MAX_XML_CHARS = 24 * 1024 * 1024;
const TITLE_MAX = 24;
const TITLE_BAD = /[。！？!?；;，,、：:\\/｜|]/;

const attrNS = (el, name) =>
  el?.getAttributeNS(W_NS, name) ?? el?.getAttribute(`w:${name}`) ?? el?.getAttribute(name) ?? '';

const local = (node) => node?.localName || node?.nodeName?.replace(/^.*:/, '') || '';
const cleanText = (s) =>
  String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\u00a0/g, ' ');

function parseXml(xml, label) {
  if (typeof DOMParser === 'undefined') throw new Error('当前环境不支持 DOCX 解析');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error(`${label} 解析失败（XML 结构异常）`);
  }
  return doc;
}

function insideSkipped(node) {
  for (let p = node?.parentNode; p; p = p.parentNode) {
    const name = local(p);
    if (name === 'del' || name === 'moveFrom' || name === 'txbxContent') return true;
  }
  return false;
}

/** 按文档顺序收集段落内文字：w:t 文本、w:tab、w:br / w:cr。 */
function paragraphText(p) {
  let out = '';
  const walk = (node) => {
    for (const child of node.childNodes) {
      const name = local(child);
      if (name === 'del' || name === 'moveFrom' || name === 'txbxContent') continue;
      if (child.namespaceURI === W_NS || !child.namespaceURI) {
        if (name === 't') out += child.textContent || '';
        else if (name === 'tab') out += '\u3000';
        else if (name === 'br' || name === 'cr') out += '\n';
        else if (name === 'noBreakHyphen') out += '-';
        else if (name === 'instrText' || name === 'delText' || name === 'sym') continue;
      }
      walk(child);
    }
  };
  walk(p);
  return cleanText(out);
}

function parseStyles(xml) {
  const map = new Map();
  if (!xml) return map;
  const doc = parseXml(xml, 'styles.xml');
  for (const st of doc.getElementsByTagNameNS(W_NS, 'style')) {
    const id = attrNS(st, 'styleId');
    if (!id) continue;
    const nameEl = st.getElementsByTagNameNS(W_NS, 'name')[0];
    const basedEl = st.getElementsByTagNameNS(W_NS, 'basedOn')[0];
    const outlineEl = st.getElementsByTagNameNS(W_NS, 'outlineLvl')[0];
    map.set(id, {
      name: attrNS(nameEl, 'val') || id,
      basedOn: attrNS(basedEl, 'val') || '',
      outline: outlineEl ? Number(attrNS(outlineEl, 'val')) : null,
    });
  }
  return map;
}

function styleInfo(styles, id) {
  const seen = new Set();
  let cur = id;
  let name = '';
  let outline = null;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const s = styles.get(cur);
    if (!s) break;
    if (!name) name = s.name;
    if (outline == null && s.outline != null) outline = s.outline;
    cur = s.basedOn;
  }
  return { name: name || id, outline };
}

const isHeadingStyle = (name) =>
  /^(heading|title|subtitle)\b/i.test(name) || /^(标题|标题\s*[1-9]|文档标题|章|节)/.test(name);
const isTitleStyle = (name, id) =>
  /^(title|文档标题)$/i.test(name) || /^title$/i.test(id || '');

function readCoreProps(xml) {
  if (!xml) return { title: '', author: '' };
  try {
    const doc = parseXml(xml, 'core.xml');
    const title = doc.getElementsByTagNameNS(DC_NS, 'title')[0]?.textContent?.trim() || '';
    const author =
      doc.getElementsByTagNameNS(DC_NS, 'creator')[0]?.textContent?.trim() ||
      doc.getElementsByTagNameNS(CP_NS, 'lastModifiedBy')[0]?.textContent?.trim() ||
      '';
    const generic = /^(administrator|user|microsoft office user|未知|匿名)$/i;
    return { title, author: generic.test(author) ? '' : author };
  } catch {
    return { title: '', author: '' };
  }
}

const AUTHOR_LINE_RE = /^\s*(?:作者|文|著者)\s*[：:]\s*(.+)$/;
// 杂志式 DOCX 常用浮动文本框排题头：「文\徐可加」，没有冒号
const AUTHOR_SLASH_RE = /^\s*(?:文|作者|著者)\s*[\\/｜|﹨]\s*(.+)$/;
const TITLE_LINE_RE = /^\s*(?:作品|书名|标题|小说名|篇名)\s*[：:]\s*(.+)$/;

const authorOf = (text) =>
  (String(text).match(AUTHOR_LINE_RE) || String(text).match(AUTHOR_SLASH_RE))?.[1]?.trim() || '';

/**
 * 文本框（w:txbxContent）里的题头 / 署名。正文段落层会跳过文本框，
 * 但真实投稿常用文本框排放书名与作者，丢在正文外会让题头区空着。
 * 只取文字不进正文，仅供元信息候选。
 */
function collectTextboxes(xmlDoc) {
  const seen = new Set();
  const texts = [];
  for (const box of xmlDoc.getElementsByTagNameNS(W_NS, 'txbxContent')) {
    for (const p of box.getElementsByTagNameNS(W_NS, 'p')) {
      const text = paragraphText(p).trim();
      if (text && !seen.has(text)) {
        seen.add(text);
        texts.push(text);
      }
    }
  }
  return texts;
}

/**
 * @param {File|Blob} file 用户选择的 DOCX
 * @returns {Promise<{blocks:object[], meta:{title:string,author:string}, source:'docx'}>}
 */
export async function parseDocx(file) {
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('无法读取 DOCX（文件可能损坏、加密或不是有效的 Word 文档）');
  }
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('无法读取 DOCX（缺少 word/document.xml）');

  const xml = await docFile.async('string');
  if (xml.length > MAX_XML_CHARS) throw new Error('DOCX 正文过大，请拆分后再导入');

  const stylesXml = zip.file('word/styles.xml');
  const styles = parseStyles(stylesXml ? await stylesXml.async('string') : '');
  const coreFile = zip.file('docProps/core.xml');
  const core = readCoreProps(coreFile ? await coreFile.async('string') : '');

  const xmlDoc = parseXml(xml, 'document.xml');
  const records = [];
  for (const p of xmlDoc.getElementsByTagNameNS(W_NS, 'p')) {
    if (insideSkipped(p)) continue;
    const pPr = p.getElementsByTagNameNS(W_NS, 'pPr')[0];
    const styleEl = pPr?.getElementsByTagNameNS(W_NS, 'pStyle')[0];
    const styleId = attrNS(styleEl, 'val');
    const info = styleInfo(styles, styleId);
    const directOutline = pPr?.getElementsByTagNameNS(W_NS, 'outlineLvl')[0];
    const outline = directOutline ? Number(attrNS(directOutline, 'val')) : info.outline;
    const heading = (outline != null && outline >= 0 && outline < 9) || isHeadingStyle(info.name);
    const titleStyle = isTitleStyle(info.name, styleId);

    const ind = pPr?.getElementsByTagNameNS(W_NS, 'ind')[0];
    const hanging = Number(attrNS(ind, 'hanging')) || Number(attrNS(ind, 'hangingChars')) || 0;
    const firstLine = Number(attrNS(ind, 'firstLine')) || Number(attrNS(ind, 'firstLineChars')) || 0;
    const indented = hanging <= 0 && firstLine > 0;

    const raw = paragraphText(p);
    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const text = line.trim();
      if (!text) continue;
      records.push({
        type: heading && i === 0 ? 'heading' : 'para',
        text,
        indent: !heading && (indented || /^[ \t\u00a0\u3000]/.test(line)),
        titleStyle: titleStyle && i === 0,
      });
    }
  }

  const blocks = records.map(({ titleStyle, ...b }) => b);
  const boxTexts = collectTextboxes(xmlDoc);
  const meta = { title: core.title, author: core.author };
  const removed = new Set();

  if (!meta.title) {
    const head = records.slice(0, 5);
    const styled = head.find((r) => r.titleStyle && r.text);
    const firstHeading = head.find((r) => r.type === 'heading' && !isChapterTitle(r.text));
    const candidate = styled || firstHeading || null;
    if (candidate) {
      meta.title = candidate.text;
      const idx = records.indexOf(candidate);
      if (idx >= 0) removed.add(idx);
    }
  } else if (records[0]?.type === 'para' && records[0].text === meta.title) {
    removed.add(0);
  }

  if (!meta.title) {
    const boxTitle = boxTexts.find(
      (t) => t.length <= TITLE_MAX && !TITLE_BAD.test(t) && !isChapterTitle(t) && !authorOf(t),
    );
    if (boxTitle) meta.title = boxTitle;
  }

  // 很多小说 DOCX 不给标题套样式，第一段就是一个短书名（如「大暑」）。满足条件才认。
  if (!meta.title && records.length > 1) {
    const first = records[0];
    if (
      first.type === 'para' &&
      first.text.length <= TITLE_MAX &&
      !TITLE_BAD.test(first.text) &&
      !isChapterTitle(first.text)
    ) {
      meta.title = first.text;
      removed.add(0);
    }
  }

  // 正文里的「作者：」「文\某某」比文档属性更接近真实署名（属性常是软件账号名）。
  const boxAuthor = boxTexts.map(authorOf).find(Boolean);
  if (boxAuthor) meta.author = boxAuthor;

  records.forEach((r, i) => {
    if (removed.has(i)) return;
    const am = authorOf(r.text);
    if (am) {
      meta.author = am;
      removed.add(i);
      return;
    }
    if (!meta.title) {
      const tm = r.text.match(TITLE_LINE_RE);
      if (tm) {
        meta.title = tm[1].trim();
        removed.add(i);
      }
    }
  });

  const kept = blocks.filter((_, i) => !removed.has(i));
  return {
    blocks: kept,
    meta: { title: meta.title.trim(), author: meta.author.trim() },
    source: 'docx',
  };
}
