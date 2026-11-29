// Pagina · Canvas 排版层（docs §二 / §5）：文本 → 全局坐标的行缓存 → 分页 / 条带窗口
//
// 与旧实现的关键区别：
// 1. 排版与渲染彻底分离：这里只产出「带全局 Y 的绘制指令」，不碰 DOM，也不绘制像素；
// 2. 行是唯一的最小排版单位：分页 / 分片只在行边界切，不重新换行、不按字符二分；
// 3. 预览、长图、分页共用同一份 items（行缓存）；切换模式只重算窗口，不重排文字。
import { EXPORT, MODES, SPEC, TYPEFACE } from '../config.js';
import { headFits } from './coverage.js';
import {
  authorLabel,
  authorName,
  coverAuthorMetrics,
  coverTitleMetrics,
  textLineHeight,
} from './templates.js';
import { breakLines } from './line-break.js';
import { baselineIn } from './text-metrics.js';
import { paginateLines } from './paginate.js';
import { normalize } from './doc-model.js';

const text = (o) => ({ t: 'text', ...o });
const rect = (x, y, w, h, color) => ({ t: 'rect', x, y, w, h, color });

const center = (left, contentW) => left + contentW / 2;

/** 竖排单列文字的绘制指令：逐字定位，列从右往左，字自上而下。 */
function verticalOps(chars, { right, top, advance, columnW, perCol, size, family, color }) {
  const ops = [];
  chars.forEach((ch, i) => {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    const colRight = right - col * columnW;
    ops.push(
      text({
        text: ch,
        x: colRight - columnW / 2,
        y: top + (row + 0.5) * advance,
        size,
        family,
        color,
        align: 'center',
        base: 'middle',
      }),
    );
  });
  return ops;
}

function fitCoverGeometry(b, c, contentW) {
  const title = Array.from(String(b.title || ''));
  const author = Array.from(authorLabel(b.author || ''));
  const authorH = c.coverH * SPEC.authorRuleHeight;
  const aGeo = author.length ? coverAuthorMetrics(author.join(''), c, authorH) : null;
  let tGeo = title.length ? coverTitleMetrics(title.join(''), c) : null;
  if (tGeo && aGeo) {
    // 题名 + 细线 + 署名必须落在版心内；超宽时按比例缩小题名字号
    const needed = tGeo.cols * tGeo.columnW + c.authorGap * 2 + c.ruleWidth + aGeo.cols * aGeo.columnW;
    if (needed > contentW) {
      const size = Math.max(c.titleMin, Math.floor((tGeo.size * contentW) / needed));
      tGeo = coverTitleMetrics(title.join(''), { ...c, title: size });
    }
  }
  return { title, author, tGeo, aGeo };
}

function coverItem(b, c, metrics, { left, right, contentW, top, blockId }) {
  const ops = [];
  const { title, author, tGeo, aGeo } = fitCoverGeometry(b, c, contentW);
  let titleLeft = right;

  if (tGeo) {
    titleLeft = right - tGeo.cols * tGeo.columnW;
    ops.push(
      ...verticalOps(title, {
        right,
        top,
        advance: tGeo.advance,
        columnW: tGeo.columnW,
        perCol: tGeo.perCol,
        size: tGeo.size,
        family: headFits(b.title) ? TYPEFACE.head : TYPEFACE.body,
        color: c.paper.ink,
      }),
    );
  }

  let ruleX = titleLeft;
  const ruleTop = top + c.coverH * SPEC.authorRuleTop;
  const ruleH = c.coverH * SPEC.authorRuleHeight;
  if (tGeo && aGeo) {
    ruleX = titleLeft - c.authorGap - c.ruleWidth;
    ops.push(rect(ruleX, ruleTop, c.ruleWidth, ruleH, c.paper.rule));
  }

  if (aGeo) {
    const authorRight = tGeo && aGeo ? ruleX - c.authorGap : right;
    ops.push(
      ...verticalOps(author, {
        // 署名与竖线平齐：从竖线顶端起排
        right: authorRight,
        top: tGeo && aGeo ? ruleTop : top,
        advance: aGeo.advance,
        columnW: aGeo.columnW,
        perCol: aGeo.perCol,
        size: aGeo.size,
        family: c.bodyFamily,
        color: c.paper.inkFaint,
      }),
    );
  }

  return {
    kind: 'cover',
    blockId,
    blockType: 'cover',
    flowY: top,
    h: c.coverH + c.coverGap,
    ops,
  };
}

function endItem(b, c, metrics, { left, contentW, top, blockId }) {
  const topPad = Math.round(c.font * SPEC.endTopPadScale);
  const ornSize = Math.round(c.author * SPEC.endOrnScale);
  const lineH = Math.ceil(c.endFont * SPEC.endLH);
  const gap = Math.round(c.author * SPEC.endLineGapScale);
  const cx = center(left, contentW);
  const family = c.bodyFamily;
  const ornTracking = ornSize * 0.9;
  const lineTracking = c.endFont * 0.16;
  const lineY = top + topPad;
  const ops = [
    text({
      text: SPEC.endOrnament,
      x: cx,
      y: lineY + baselineIn(lineH, metrics.box(ornSize, family)),
      size: ornSize,
      family,
      color: c.paper.rule,
      tracking: ornTracking,
      align: 'center',
    }),
  ];

  const lineText = [b.title && `《${b.title}》`, b.author && `文 ${authorName(b.author)}`]
    .filter(Boolean)
    .join(' · ');
  if (lineText) {
    const y = lineY + lineH + gap;
    ops.push(
      text({
        text: lineText,
        x: cx,
        y: y + baselineIn(lineH, metrics.box(c.endFont, family)),
        size: c.endFont,
        family,
        color: c.paper.inkFaint,
        tracking: lineTracking,
        align: 'center',
      }),
    );
  }

  return {
    kind: 'end',
    blockId,
    blockType: 'end',
    flowY: top,
    h: topPad + lineH + (lineText ? gap + lineH : 0),
    ops,
  };
}

function headingItem(b, c, metrics, { left, contentW, top, blockId }) {
  const size = c.chapter;
  const family = headFits(b.text) ? TYPEFACE.head : TYPEFACE.body;
  const lineH = Math.ceil(size * SPEC.chapterLH);
  const tracking = size * SPEC.chapterLS;
  const markH = Math.max(2, Math.round(size * 0.06));
  const markGap = Math.round(size * 0.55);
  const box = metrics.box(size, family);
  const lines = breakLines(b.text, {
    width: contentW,
    charAdv: (ch) => metrics.adv(size, family, ch),
    tracking,
  });
  const markY = top + c.chapterTop;
  const textTop = markY + markH + markGap;
  const ops = [rect(left, markY, Math.round(size * 2.2), markH, c.paper.rule)];
  lines.forEach((ln, i) => {
    ops.push(
      text({
        text: ln.text,
        x: left,
        y: textTop + i * lineH + baselineIn(lineH, box),
        size,
        family,
        color: c.paper.ink,
        tracking,
        maxW: contentW,
      }),
    );
  });
  return {
    kind: 'heading',
    blockId,
    blockType: 'heading',
    text: lines.map((ln) => ln.text).join(''),
    flowY: top,
    h: c.chapterTop + markH + markGap + lines.length * lineH + c.chapterGap,
    ops,
  };
}

/** 一个正文段落 → 若干行 item（全局 Y 递增）。 */
function paragraphItems(b, c, metrics, { left, contentW, top, blockId }) {
  const size = c.font;
  const family = c.bodyFamily;
  const lineH = textLineHeight(c);
  const tracking = size * SPEC.bodyLS;
  const indent = Math.round(size * SPEC.indent);
  const box = metrics.box(size, family);
  const baseline = baselineIn(lineH, box);
  const lines = breakLines(b.text, {
    width: contentW,
    firstWidth: contentW - indent,
    charAdv: (ch) => metrics.adv(size, family, ch),
    tracking,
  });
  const items = [];
  let y = top;
  lines.forEach((ln, i) => {
    const last = i === lines.length - 1;
    const first = i === 0;
    const x = left + (first ? indent : 0);
    const maxW = contentW - (first ? indent : 0);
    const h = lineH + (last ? c.paraGap : 0);
    items.push({
      kind: 'line',
      blockId,
      blockType: 'para',
      lineIndex: i,
      linesInBlock: lines.length,
      flowY: y,
      h,
      text: ln.text,
      ops: [
        text({
          text: ln.text,
          x,
          y: y + baseline,
          size,
          family,
          color: c.paper.ink,
          tracking,
          maxW,
          justify: !last,
        }),
      ],
    });
    y += h;
  });
  return items;
}

/**
 * 把内容块展开成带全局 Y 的 item 序列（行缓存）。
 * items 是分页、条带切分、预览、导出的唯一数据源；之后任何阶段都不再换行。
 */
export function layoutFlow(blocks, { c, metrics }) {
  const contentW = c.pageWidth - c.padX * 2;
  const left = c.padX;
  const right = left + contentW;
  const items = [];
  let y = c.padTop;

  blocks.forEach((b, blockId) => {
    if (b.type === 'para') {
      const rows = paragraphItems(b, c, metrics, { left, contentW, top: y, blockId });
      rows.forEach((it) => items.push(it));
      if (rows.length) y = rows[rows.length - 1].flowY + rows[rows.length - 1].h;
    } else if (b.type === 'heading') {
      const it = headingItem(b, c, metrics, { left, contentW, top: y, blockId });
      items.push(it);
      y += it.h;
    } else if (b.type === 'cover') {
      const it = coverItem(b, c, metrics, { left, right, contentW, top: y, blockId });
      items.push(it);
      y += it.h;
    } else {
      const it = endItem(b, c, metrics, { left, contentW, top: y, blockId });
      items.push(it);
      y += it.h;
    }
  });

  return {
    items,
    totalH: y + c.padBottom,
    contentW,
    left,
    right,
  };
}

/** 按行 / 块的起点把长图切成条带；切点只落在 item 边界，字形不会被切片。 */
export function stripRanges(items, totalH, targetH) {
  const cuts = [0];
  let start = 0;
  for (const it of items) {
    if (it.flowY - start > targetH + 0.5) {
      cuts.push(it.flowY);
      start = it.flowY;
    }
  }
  if (cuts[cuts.length - 1] !== totalH) cuts.push(totalH);
  return cuts.slice(1).map((b, i) => ({ a: cuts[i], b, h: b - cuts[i] }));
}

function opsBetween(items, a, b) {
  const ops = [];
  items.forEach((it) => {
    if (it.flowY >= a && it.flowY < b) ops.push(...it.ops);
  });
  return ops;
}

function ellipsize(label, maxW, adv, tracking) {
  const chars = Array.from(label);
  let w = 0;
  for (let i = 0; i < chars.length; i += 1) {
    const cw = adv(chars[i]) + (i ? tracking : 0);
    if (w + cw > maxW) return `${chars.slice(0, Math.max(0, i - 1)).join('')}…`;
    w += cw;
  }
  return label;
}

function footOps({ c, meta, pageNo, pageCount, originY, sheetH, metrics, left, contentW }) {
  const size = c.footFont;
  const family = c.bodyFamily;
  const tracking = size * 0.18;
  const footTop = originY + sheetH - c.padBottom - c.footH;
  const box = metrics.box(size, family);
  const baseline = footTop + baselineIn(c.footH, box);
  const pad = (n) => String(n).padStart(EXPORT.pageNamePad, '0');
  const title = ellipsize(
    meta.title || SPEC.footFallback,
    contentW * 0.62,
    (ch) => metrics.adv(size, family, ch),
    tracking,
  );
  return [
    rect(left, footTop, contentW * 0.36, 1, c.paper.line),
    text({ text: title, x: left, y: baseline, size, family, color: c.paper.inkFaint, tracking }),
    text({
      text: `${pad(pageNo)} / ${pad(pageCount)}`,
      x: left + contentW,
      y: baseline,
      size,
      family,
      color: c.paper.inkFaint,
      tracking,
      align: 'right',
    }),
  ];
}

function buildWindows(items, ranges, { c, meta, metrics, mode, totalH }) {
  const long = mode === MODES.long.id;
  const sheetH = MODES.pages.h;
  const windows = ranges.map((range, index) => {
    const first = items.find((it) => it.flowY >= range.a && it.flowY < range.b);
    const originY = long ? range.a : (first ? first.flowY : c.padTop) - c.padTop;
    const ops = opsBetween(items, range.a, range.b);
    const pageNo = long ? 0 : index + 1;
    if (!long) {
      ops.push(
        ...footOps({
          c,
          meta,
          pageNo,
          pageCount: ranges.length,
          originY,
          sheetH,
          metrics,
          left: c.padX,
          contentW: c.pageWidth - c.padX * 2,
        }),
      );
    }
    return {
      index,
      pageNo,
      pageCount: long ? 0 : ranges.length,
      originY,
      width: c.pageWidth,
      height: long ? range.h : sheetH,
      ops,
      start: range.a,
      end: range.b,
      used: range.used || 0,
    };
  });
  return { windows, totalH };
}

/** 分页 / 条带计划的结构性校验（不做像素比对，像素尺寸由 Worker 复核）。 */
function checkPlan({ items, pages, windows, mode, expectedBody, capacity }) {
  const checks = [];
  const joined = normalize(
    items
      .filter((it) => it.kind === 'line' || it.kind === 'heading')
      .map((it) => it.text)
      .join(''),
  );
  checks.push({ name: '正文完整性', ok: joined === normalize(expectedBody) });
  checks.push({
    name: '页面溢出',
    ok: pages.every(
      (pg) =>
        pg.used <= capacity + 0.01 ||
        (pg.end - pg.start === 1 && items[pg.start]?.kind !== 'line'),
    ),
  });

  if (mode !== MODES.long.id) {
    checks.push({
      name: '题头后无正文',
      ok:
        !expectedBody ||
        !!pages[0] &&
          items
            .slice(pages[0].start, pages[0].end)
            .some((it) => it.kind === 'line'),
    });
    checks.push({
      name: '标题落单',
      ok: pages.every((pg) => {
        const last = items[pg.end - 1];
        if (!last || last.kind !== 'heading') return true;
        return pg.end === items.length; // 标题就是全文最后一块时无正文可陪
      }),
    });
    checks.push({
      name: '孤行',
      ok: pages.every((pg) => {
        const groups = new Map();
        for (let k = pg.start; k < pg.end; k += 1) {
          const it = items[k];
          if (it.kind !== 'line') continue;
          const g = groups.get(it.blockId) || { count: 0, total: it.linesInBlock };
          g.count += 1;
          groups.set(it.blockId, g);
        }
        return [...groups.values()].every((g) => g.count >= Math.min(2, g.total) || g.count === g.total);
      }),
    });
  }

  return checks;
}

/** 两种输出形式的版心几何：长文按条带、分页按固定页。 */
export function contentBox(mode) {
  const long = mode === MODES.long.id;
  const m = long ? MODES.long : MODES.pages;
  return {
    pageW: m.w,
    sheetH: long ? m.stripH : m.h,
    hasFoot: !long,
  };
}

/** 某一页 / 条带内正文区的可用高度（c 已知）。 */
export function contentHeight(box, c) {
  const base = box.sheetH - c.padTop - c.padBottom;
  return box.hasFoot ? base - c.footH : base;
}

/**
 * 完整排版计划：内容块 → 行缓存 → 分页 / 条带窗口。
 * 预览与导出共用 windows；切换清晰度 / 强制条带高度不会触发重新排版。
 * @param {object[]} blocks 已含题头 / 落款的块序列
 * @param {{mode:string, c:object, metrics:object, expectedBody?:string, stripTarget?:number}} opts
 */
export function planDocument(
  blocks,
  { mode, c, metrics, expectedBody = '', meta = {}, stripTarget = MODES.long.stripH },
) {
  const box = contentBox(mode);
  const flow = layoutFlow(blocks, { c, metrics });
  const long = mode === MODES.long.id;

  if (long) {
    const ranges = stripRanges(flow.items, flow.totalH, stripTarget);
    const { windows } = buildWindows(flow.items, ranges, {
      c,
      meta: {},
      metrics,
      mode,
      totalH: flow.totalH,
    });
    const checks = checkPlan({
      items: flow.items,
      pages: [],
      windows,
      mode,
      expectedBody,
      capacity: flow.totalH,
    });
    return {
      mode,
      c,
      box,
      contentW: flow.contentW,
      items: flow.items,
      windows,
      sheets: windows,
      heights: ranges.map((r) => r.h),
      totalH: flow.totalH,
      count: windows.length,
      checks,
    };
  }

  const capacity = contentHeight(box, c);
  const pages = paginateLines(flow.items, { capacity });
  const ranges = pages.map((pg, i) => ({
    a: flow.items[pg.start]?.flowY ?? c.padTop,
    b: i + 1 < pages.length ? flow.items[pages[i + 1].start].flowY : Number.POSITIVE_INFINITY,
    used: pg.used,
    start: pg.start,
    end: pg.end,
  }));
  // 末页窗口的上界用页高即可（opsBetween 只按起点筛选）
  ranges.forEach((r) => {
    if (!Number.isFinite(r.b)) r.b = flow.totalH;
  });
  const { windows } = buildWindows(flow.items, ranges, {
    c,
    meta,
    metrics,
    mode,
    totalH: flow.totalH,
  });
  windows.forEach((w, i) => {
    w.start = pages[i].start;
    w.end = pages[i].end;
    w.used = pages[i].used;
  });
  const checks = checkPlan({
    items: flow.items,
    pages: pages.map((pg, i) => ({ ...pg, used: windows[i].used })),
    windows,
    mode,
    expectedBody,
    capacity,
  });
  return {
    mode,
    c,
    box,
    contentW: flow.contentW,
    items: flow.items,
    windows,
    sheets: windows,
    heights: windows.map((w) => w.height),
    totalH: flow.totalH,
    count: windows.length,
    checks,
  };
}
