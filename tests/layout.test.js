// 排版层回归（node --test）：行缓存、全局 Y、两种模式共用排版结果、条带只切行边界。
import test from 'node:test';
import assert from 'node:assert/strict';
import { BODY_FONTS, MODES, SPEC } from '../src/config.js';
import { createCtx, authorLabel } from '../src/core/templates.js';
import { layoutFlow, planDocument, stripRanges } from '../src/core/layout.js';
import { bodyText, normalize } from '../src/core/doc-model.js';

const metrics = {
  adv: (size) => size,
  box: (size) => ({ ascent: size * 0.88, descent: size * 0.12 }),
};
const c = createCtx({
  pageWidth: SPEC.baseWidth,
  density: { v: 42 },
  leading: { v: 1.92 },
  paper: 'white',
  bodyFont: BODY_FONTS[0],
});

const body = '夜风穿过长街，灯影在水洼里碎成一地银白。他站在檐下没有动，像在等一个不会来的人。';
const blocks = [
  { type: 'cover', title: '长夜将至', author: '沈砚' },
  { type: 'heading', text: '第一章 夜行' },
  { type: 'para', text: body.repeat(3) },
  { type: 'para', text: body.repeat(4) },
  { type: 'heading', text: '第二章 破晓' },
  { type: 'para', text: body.repeat(2) },
  { type: 'end', title: '长夜将至', author: '沈砚' },
];
const expected = bodyText(blocks);

const plan = (mode, extra = {}) =>
  planDocument(blocks, { mode, c, metrics, expectedBody: expected, meta: { title: '长夜将至' }, ...extra });

test('行缓存：每行都有全局 Y，块内行号连续，行高覆盖整块', () => {
  const { items, totalH } = layoutFlow(blocks, { c, metrics });
  const lines = items.filter((it) => it.kind === 'line');
  assert.ok(lines.length > 20);
  lines.forEach((it) => {
    assert.ok(Number.isFinite(it.flowY));
    assert.ok(it.h > 0);
    assert.equal(it.lineIndex, it.lineIndex | 0);
    assert.ok(it.lineIndex < it.linesInBlock);
  });
  for (let i = 1; i < items.length; i += 1) {
    assert.ok(items[i].flowY >= items[i - 1].flowY);
  }
  assert.ok(totalH > items.at(-1).flowY);
  assert.equal(totalH, items.at(-1).flowY + items.at(-1).h + c.padBottom);

  const cover = items[0];
  assert.equal(cover.kind, 'cover');
  assert.equal(cover.flowY, c.padTop);
  const end = items.at(-1);
  assert.equal(end.kind, 'end');
});

test('题头署名：显示「文　作者名」，与竖线顶端对齐，落款不再写「著」', () => {
  assert.equal(authorLabel('沈砚'), '文　沈砚');
  assert.equal(authorLabel('沈砚 著'), '文　沈砚');
  assert.equal(authorLabel('文：沈砚'), '文　沈砚');
  assert.equal(authorLabel(''), '');

  const { items } = layoutFlow(blocks, { c, metrics });
  const cover = items[0];
  const rule = cover.ops.find((op) => op.t === 'rect');
  const authorOps = cover.ops.filter((op) => op.t === 'text' && op.size === c.author);
  assert.equal(authorOps.map((op) => op.text).join(''), '文　沈砚');
  assert.ok(authorOps.every((op) => op.x === authorOps[0].x), '署名保持单列');
  const advance = c.author * (1 + SPEC.authorLS);
  assert.ok(Math.abs(authorOps[0].y - (rule.y + advance / 2)) < 1e-9, '首字应与竖线顶端平齐');

  const endText = items.at(-1).ops.find((op) => op.t === 'text' && /《/.test(op.text));
  assert.match(endText.text, /文 沈砚/);
  assert.doesNotMatch(endText.text, /著/);
});

test('两种模式共用同一份排版结果：切换模式不重新换行', () => {
  const long = plan(MODES.long.id);
  const pages = plan(MODES.pages.id);
  const sig = (p) => p.items.map((it) => [it.kind, Math.round(it.flowY), it.text || '']);
  assert.deepEqual(sig(long), sig(pages));
  assert.equal(long.totalH, pages.totalH);
});

test('完整性：行文本 + 标题文本逐字等于原文（忽略空白）', () => {
  for (const mode of [MODES.long.id, MODES.pages.id]) {
    const p = plan(mode);
    const joined = normalize(
      p.items
        .filter((it) => it.kind === 'line' || it.kind === 'heading')
        .map((it) => it.text)
        .join(''),
    );
    assert.equal(joined, normalize(expected));
    const check = p.checks.find((x) => x.name === '正文完整性');
    assert.equal(check.ok, true, `${mode} 完整性校验失败`);
    assert.ok(p.checks.every((x) => x.ok), `${mode} 存在结构性校验失败`);
  }
});

test('段落首行缩进只出现一次，接续行顶格，所有行都不超版心', () => {
  const p = plan(MODES.long.id);
  const contentW = p.contentW;
  for (const it of p.items.filter((x) => x.kind === 'line')) {
    const op = it.ops[0];
    assert.equal(op.t, 'text');
    assert.ok(op.x >= c.padX);
    assert.ok(op.maxW <= contentW + 0.01);
    if (it.lineIndex === 0) assert.equal(op.x, c.padX + Math.round(c.font * SPEC.indent));
    else assert.equal(op.x, c.padX);
    assert.equal(op.justify, it.lineIndex < it.linesInBlock - 1);
  }
});

test('分页窗口：只在行边界切、页高固定、页脚页码连续、正文不丢', () => {
  const p = plan(MODES.pages.id);
  assert.equal(p.windows.length, p.count);
  p.windows.forEach((w, i) => {
    assert.equal(w.height, MODES.pages.h);
    assert.ok(w.originY >= 0);
    assert.ok(w.start <= w.end && w.end <= p.items.length);
    if (i) assert.equal(w.start, p.windows[i - 1].end, '页与页之间不得有空隙');
    const numbers = w.ops.filter((op) => op.t === 'text' && /\d{2} \/ \d{2}/.test(op.text));
    assert.equal(numbers.length, 1);
    assert.match(numbers[0].text, new RegExp(`^0?${i + 1} /`));
    w.ops.forEach((op) => assert.ok(op.y === undefined || op.y >= w.originY - 0.01));
  });
  assert.equal(p.windows.at(-1).end, p.items.length);
  assert.equal(
    normalize(p.windows.flatMap((w) => w.ops.filter((op) => op.t === 'text')).map((op) => op.text).join('')).includes(
      normalize(expected).slice(0, 20),
    ),
    true,
  );
});

test('条带窗口：切点只落在 item 起点，范围连续，高度累加等于总高', () => {
  const p = plan(MODES.long.id, { stripTarget: MODES.long.stripH });
  const tops = new Set(p.items.map((it) => it.flowY).concat(p.totalH));
  let at = 0;
  p.windows.forEach((w) => {
    assert.equal(w.start, at);
    assert.ok(w.start === 0 || tops.has(w.start), '切点必须落在行 / 块起点');
    assert.ok(w.height > 0);
    assert.equal(w.originY, w.start);
    at = w.end;
  });
  assert.equal(at, p.totalH);
  assert.equal(
    p.windows.reduce((s, w) => s + w.height, 0),
    p.totalH,
  );
  assert.equal(p.windows.length, p.count);
});

test('stripRanges 是纯几何：不跨 item 切、不产生空条带、末条带收尾于总高', () => {
  const items = Array.from({ length: 100 }, (_, i) => ({ flowY: i * 100, h: 100 }));
  const ranges = stripRanges(items, 10000, 1920);
  assert.equal(ranges[0].a, 0);
  assert.equal(ranges.at(-1).b, 10000);
  ranges.forEach((r, i) => {
    assert.ok(r.h > 0);
    assert.ok(r.h <= 1920 + 100, '条带最多多出一行');
    if (i) assert.equal(r.a, ranges[i - 1].b);
  });
  assert.equal(
    ranges.reduce((s, r) => s + r.h, 0),
    10000,
  );
});

test('空文档仍给出一个空窗口，渲染端可以画出空白纸面', () => {
  const p = planDocument([], { mode: MODES.pages.id, c, metrics, expectedBody: '' });
  assert.equal(p.count, 1);
  assert.equal(p.items.length, 0);
  assert.equal(p.windows[0].height, MODES.pages.h);
  assert.ok(p.checks.every((x) => x.ok));

  const l = planDocument([], { mode: MODES.long.id, c, metrics, expectedBody: '' });
  assert.equal(l.count, 1);
  assert.ok(l.totalH > 0);
});
