// Pagina · 排版模板：把 SPEC（1080 基准）换算成某一页宽下的实际度量
// 纯计算，无 DOM。所有模块共用同一个 ctx 对象，避免「量是一套、画是另一套」。
import { SPEC, TYPEFACE } from '../config.js';
import { paperPreset } from './paper.js';

/**
 * @param {{pageWidth:number, density:{v:number}, leading:{v:number}, paper?:object|string, bodyFont?:object}} opts
 *   paper 可传预设对象或 id；缺失 / 未知 id 回落默认纸面
 * @returns {object} 版式上下文 c（像素值 + 缩放系数 u + 底图预设）
 */
export function createCtx({ pageWidth, density, leading, paper, bodyFont }) {
  const u = pageWidth / SPEC.baseWidth;
  const px = (v) => Math.max(1, Math.round(v * u));
  const c = {
    pageWidth,
    u,
    px,
    paper: paperPreset(typeof paper === 'string' ? paper : paper?.id),
    bodyFamily: bodyFont?.family || TYPEFACE.body,
    padX: px(SPEC.padX),
    padTop: px(SPEC.padTop),
    padBottom: px(SPEC.padBottom),
    footH: px(SPEC.footH),
    frameInset: px(SPEC.frameInset),
    font: px(density.v),
    lh: leading.v,
    title: px(SPEC.title), // 书名字号上限
    titleMin: px(SPEC.titleMin),
    author: px(SPEC.author),
    coverH: px(SPEC.coverH),
    coverGap: px(SPEC.coverGap),
    chapter: px(SPEC.chapter),
  };
  c.chapterTop = Math.round(c.chapter * SPEC.chapterTop);
  c.chapterGap = Math.round(c.chapter * SPEC.chapterGap);
  c.paraGap = Math.round(c.font * SPEC.paraGap);
  c.footFont = Math.round(c.font * SPEC.footFontScale);
  c.endFont = Math.round(c.author * SPEC.endFontScale);
  c.authorGap = Math.round(c.author * SPEC.authorRuleScale);
  c.ruleWidth = Math.max(2, Math.round(SPEC.authorRuleWidth * u));
  // 底图不影响任何度量，只影响导出时的 fallback 底色（不进测量缓存签名）
  c.paperBase = c.paper.bottom;
  return c;
}

/** 正文行高（像素，取整后用于孤行判定的最小计量单位）。 */
export const textLineHeight = (c) => Math.ceil(c.font * c.lh);

/**
 * 测量缓存签名：这些值任一变化，之前量出的高度全部作废。
 * @param {object} c @param {number} contentW 版心宽度
 */
export const measureSignature = (c, contentW) =>
  [
    contentW,
    c.font,
    c.lh,
    c.chapter,
    c.author,
    c.coverH,
    c.coverGap,
    c.paraGap,
    c.chapterGap,
    c.chapterTop,
    c.u,
    c.bodyFamily,
  ].join('|');

/**
 * 竖排书名：带高固定，字数越多字号越小（超过阈值可占多列），保证不超出版心。
 * 竖排下列高 = 字数 × 字号 × (1 + letter-spacing)，留安全余量避免意外多开一列。
 */
export function coverTitlePx(title, c) {
  const n = Math.max(1, Array.from(String(title)).length);
  const cols = n > SPEC.titleMaxChars ? SPEC.titleCols : 1;
  const fit = Math.floor((c.coverH * cols * SPEC.titleSafety) / (n * (1 + SPEC.titleLS)));
  return Math.max(c.titleMin, Math.min(c.title, fit));
}

/** 署名名字：去掉「文 / 作者 / 著者」前缀与结尾的「著」，只保留姓名。 */
export const authorName = (author) =>
  String(author || '')
    .trim()
    .replace(/^(?:文|作者|著者)(?:\s*[：:／|\\/]\s*|\s+)/, '')
    .replace(/\s+著$/, '')
    .trim();

/** 题头竖排署名：统一显示为「文　作者名」，空署名不显示。 */
export const authorLabel = (author) => {
  const name = authorName(author);
  return name ? `文　${name}` : '';
};

/**
 * 竖排题名的几何：字号、每列字数、列数、列宽。
 * 字数越多字号越小；列数受 SPEC.titleCols 限制，保证不会把署名挤出题头区。
 * @returns {{size:number, advance:number, perCol:number, cols:number, columnW:number}}
 */
export function coverTitleMetrics(title, c) {
  const chars = Array.from(String(title || ''));
  const n = Math.max(1, chars.length);
  let size = Math.max(c.titleMin, Math.min(c.title, coverTitlePx(title, c)));
  for (; size > c.titleMin; size -= 1) {
    const advance = size * (1 + SPEC.titleLS);
    const perCol = Math.max(1, Math.floor((c.coverH * SPEC.titleSafety) / advance));
    if (Math.ceil(n / perCol) <= SPEC.titleCols) break;
  }
  const advance = size * (1 + SPEC.titleLS);
  const perCol = Math.max(1, Math.floor((c.coverH * SPEC.titleSafety) / advance));
  return {
    size,
    advance,
    perCol,
    cols: Math.ceil(n / perCol),
    columnW: Math.round(size * SPEC.titleLH),
  };
}

/** 竖排署名的几何（单列足够容纳常见署名，超长时自动加列）。maxH 为可用列高。 */
export function coverAuthorMetrics(label, c, maxH = c.coverH) {
  const n = Math.max(1, Array.from(String(label || '')).length);
  const advance = c.author * (1 + SPEC.authorLS);
  const perCol = Math.max(1, Math.floor((maxH * SPEC.titleSafety) / advance));
  return {
    size: c.author,
    advance,
    perCol,
    cols: Math.ceil(n / perCol),
    columnW: Math.round(c.author * SPEC.authorLH),
  };
}
