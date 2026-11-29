// Pagina · 行级自动分页（纯算法，测量结果由排版层预先缓存）
// 关键口径（docs/PRODUCT-SPEC.md §三 / §五）：
// 1. 只在「行」边界翻页，不再按字符二分切割 → 同一段不会在字中间被卡断；
// 2. 填充优先：本页能放下就放，放不下才翻页；
// 3. 孤行 / 寡行控制：页尾不留一行，页首接续片至少两行；
// 4. 章节标题后至少同页排出 headingBodyLines 行正文，否则标题一起翻页；
// 5. 全文最后一段不拆出少于 minLastLines 行的末页；
// 6. 题头 / 落款不可拆分。
import { PAGINATION } from '../config.js';

const isLine = (it) => it.kind === 'line';

function sumHeight(items, from, count) {
  let h = 0;
  for (let k = from; k < from + count && k < items.length; k += 1) h += items[k].h;
  return h;
}

/** 从 from 起连续 n 行里有几行能放进 room（含每行自带段距）。 */
function fitCount(items, from, count, room) {
  let used = 0;
  let n = 0;
  for (let k = from; k < from + count && k < items.length; k += 1) {
    if (used + items[k].h > room + 0.01) break;
    used += items[k].h;
    n += 1;
  }
  return n;
}

/** 标题后正文行的高度（跨过空行 / 其他标题时停止前瞻）。 */
function headingBodyHeight(items, from, lines) {
  let h = 0;
  let seen = 0;
  for (let k = from; k < items.length && seen < lines; k += 1) {
    const it = items[k];
    if (!isLine(it)) break;
    h += it.h;
    seen += 1;
  }
  return h;
}

/**
 * @param {Array<object>} items 排版层产出的行 / 标题 / 题头 / 落款序列（已排序，带 h）
 * @param {{capacity:number, rules?:object}} opts capacity = 版心可用高度（分页模式已扣页脚）
 * @returns {Array<{start:number,end:number,used:number}>} 每页的 item 区间 [start, end)
 */
export function paginateLines(items, { capacity, rules = PAGINATION }) {
  if (!items.length) return [{ start: 0, end: 0, used: 0 }];
  const pages = [];
  const lastBlockId = items[items.length - 1].blockId;
  let i = 0;

  while (i < items.length) {
    const pageStart = i;
    let used = 0;

    while (i < items.length) {
      const it = items[i];
      const room = capacity - used;

      // 题头 / 落款：整块不可拆；放不下就翻页（哪怕空页也整块占一页）
      if (it.kind === 'cover' || it.kind === 'end') {
        if (pageStart !== i && it.h > room + 0.01) break;
        used += it.h;
        i += 1;
        continue;
      }

      // 章节标题：与后两行正文同页，否则标题一起翻页
      if (it.kind === 'heading') {
        const need = it.h + headingBodyHeight(items, i + 1, rules.headingBodyLines);
        if (pageStart !== i && need > room + 0.01) break;
        used += it.h;
        i += 1;
        continue;
      }

      // 正文行
      const linesLeft = it.linesInBlock - it.lineIndex;
      const fit = fitCount(items, i, linesLeft, room);

      if (fit === 0) break;

      if (fit >= linesLeft) {
        for (let k = 0; k < linesLeft; k += 1) used += items[i + k].h;
        i += linesLeft;
        continue;
      }

      // 需要拆段：只拆行，不拆字
      let put = fit;
      let tail = linesLeft - put;

      // 页首只留一行 = 孤行 → 从本页借回一行，让接续片有两行
      if (tail === 1) {
        tail = 2;
        put -= 1;
      }

      // 本页只剩一行就不放，整段翻页
      if (put < rules.minFillLines) put = 0;

      // 全文最后一段：末页至少 minLastLines 行；整段能装下就整段挪到下一页。
      // 但若本行紧跟在章节标题之后，必须保证标题下仍有正文，不能为末页行数把标题落单。
      const afterHeading = i > 0 && items[i - 1].kind === 'heading';
      if (put > 0 && !afterHeading && it.blockId === lastBlockId) {
        const tailNow = linesLeft - put;
        if (tailNow > 0 && tailNow < rules.minLastLines) {
          if (sumHeight(items, i, linesLeft) <= capacity) {
            put = 0;
          } else {
            const maxPut = linesLeft - rules.minLastLines;
            if (maxPut >= rules.minFillLines) put = Math.min(put, maxPut);
          }
        }
      }

      if (put === 0) break;

      for (let k = 0; k < put; k += 1) used += items[i + k].h;
      i += put;
      break;
    }

    // 空页兜底：题头 / 落款 / 单行标题本身高于页容量时独占一页，绝不静默丢内容
    if (i === pageStart) {
      const it = items[i];
      if (it.kind === 'cover' || it.kind === 'end' || it.kind === 'heading') {
        pages.push({ start: i, end: i + 1, used: it.h });
        i += 1;
        continue;
      }
      throw new Error('页容量不足：至少放不下一行正文，请减小字号或增大页面');
    }

    pages.push({ start: pageStart, end: i, used });
  }

  return pages;
}
