// 行级分页回归（node --test，无需浏览器）
// 分页只消费排版层缓存的「行 + 高度」，任何规则都不得在字符中间切段。
import test from 'node:test';
import assert from 'node:assert/strict';
import { paginateLines } from '../src/core/paginate.js';

const H = 80;
const line = (blockId, lineIndex, linesInBlock, h = H) => ({
  kind: 'line',
  blockId,
  lineIndex,
  linesInBlock,
  h,
});
const para = (blockId, n, h = H) =>
  Array.from({ length: n }, (_, i) => line(blockId, i, n, h));
const cover = (h = 500) => ({ kind: 'cover', blockId: 0, h });
const heading = (blockId, h = 150) => ({ kind: 'heading', blockId, h });

const run = (items, capacity) => paginateLines(items, { capacity });
const linesOn = (items, pg) => items.slice(pg.start, pg.end).filter((it) => it.kind === 'line');

test('填充优先：本页剩两行就拆段填满，不把整段推到下一页', () => {
  const items = [...para(1, 3), ...para(2, 7)];
  const pages = run(items, 400);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].end, 5);
  assert.equal(pages[0].used, 400);
  assert.deepEqual(
    pages.map((pg) => linesOn(items, pg).map((b) => `${b.blockId}:${b.lineIndex}`)),
    [
      ['1:0', '1:1', '1:2', '2:0', '2:1'],
      ['2:2', '2:3', '2:4', '2:5', '2:6'],
    ],
  );
});

test('孤行控制：页尾不留一行，接续片至少两行', () => {
  const items = para(1, 6);
  const pages = run(items, 400);
  // 末段至少四行的规则下，首段 6 行会被拆成 2 + 4，而不是 4 + 2
  assert.deepEqual(
    pages.map((pg) => pg.end - pg.start),
    [2, 4],
  );
  pages.forEach((pg) => assert.ok(linesOn(items, pg).length >= 2));
});

test('页首只剩一行时从上一页借一行，保证接续片两行', () => {
  const items = [...para(1, 5), ...para(2, 6)];
  const pages = run(items, 400);
  pages.forEach((pg) => assert.ok(linesOn(items, pg).length >= 2));
});

test('章节标题后没有两行正文就带标题一起翻页，标题绝不落单', () => {
  const items = [...para(1, 3), heading(2), ...para(3, 4)];
  const pages = run(items, 400);
  const idx = items.findIndex((it) => it.kind === 'heading');
  const page = pages.find((pg) => idx >= pg.start && idx < pg.end);
  assert.ok(page);
  assert.equal(page.start, idx, '标题应位于新页页首');
  assert.ok(page.end > idx + 1, '标题后必须有同页正文');
  assert.ok(linesOn(items, page).length >= 2);
  pages.forEach((pg) => assert.notEqual(items[pg.end - 1]?.kind, 'heading'));
});

test('全文最后一段不拆出少于四行的末页：整段能装下就整体后移', () => {
  const items = [...para(1, 3), ...para(2, 6)];
  const pages = run(items, 400);
  const last = pages.at(-1);
  assert.ok(linesOn(items, last).length >= 4);
  assert.deepEqual(
    pages.map((pg) => linesOn(items, pg).length),
    [5, 4],
  );
});

test('题头 / 落款不可拆：高于页容量时整块独占一页，绝不抛错', () => {
  const items = [cover(500), ...para(1, 3)];
  const pages = run(items, 400);
  assert.equal(pages[0].end, 1);
  assert.equal(pages[0].used, 500);
  assert.ok(pages.slice(1).every((pg) => linesOn(items, pg).length >= 2));

  const end = { kind: 'end', blockId: 9, h: 460 };
  const withEnd = run([...para(1, 2), end], 400);
  const endPage = withEnd.find((pg) => pg.end === withEnd.at(-1).end);
  assert.ok(endPage);
  assert.equal(withEnd.at(-1).end, withEnd.at(-1).start + 1, '落款必须独占末页');
});

test('页容量连一个字符都放不下时如实抛错，绝不静默超版心', () => {
  assert.throws(() => run([line(1, 0, 1, 100)], 40), /页容量不足/);
});

test('空文档仍产出一个空页；所有页的 used 不超过容量（整块装饰除外）', () => {
  assert.deepEqual(run([], 400), [{ start: 0, end: 0, used: 0 }]);
  const items = [cover(), heading(1), ...para(2, 12), { kind: 'end', blockId: 3, h: 200 }];
  const pages = run(items, 400);
  pages.forEach((pg) => {
    if (pg.end - pg.start === 1 && items[pg.start].kind !== 'line') return;
    assert.ok(pg.used <= 400 + 0.01);
  });
});

test('分页不修改输入行，也不产生重复 / 遗漏', () => {
  const items = [cover(), heading(1), ...para(2, 30)];
  const snapshot = JSON.stringify(items);
  const pages = run(items, 500);
  assert.equal(JSON.stringify(items), snapshot);
  const seen = pages.flatMap((pg) => items.slice(pg.start, pg.end));
  assert.equal(seen.length, items.length);
  seen.forEach((it, i) => assert.equal(it, items[i]));
});
