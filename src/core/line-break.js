// Pagina · 中文行级换行（纯算法，无需 DOM）
// 口径（docs/PRODUCT-SPEC.md「段落口径」）：
// 1. 一个段落只在行边界断开，绝不在字中间截断，也不改写字数；
// 2. 首行缩进由调用方通过 firstWidth 让出，接续行整行宽；
// 3. 中文禁则：句读 / 收尾标点不得行首，开引号 / 开括号不得行尾；拉丁词不拆。
// 宽度按“逐字步进”计算（字宽 + 字距），渲染端用同一套算法逐字绘制，
// 因此换行决策与落字位置严格一致。

const OPENERS = new Set('（【《「『〈“‘([{');
const CLOSERS = new Set('，。！？；：、）》」』〉”’…—·,.!?;:)]}％%');
const WORD = /[0-9A-Za-z]/;
const MARK = /\p{M}/u;

export const isSpace = (ch) => ch === ' ' || ch === '\t' || ch === '\u00a0' || ch === '\u3000';

/** 相邻两字之间是否允许断行。 */
export function canBreak(prev, next) {
  if (isSpace(prev) || isSpace(next)) return true;
  if (MARK.test(next)) return false;
  if (CLOSERS.has(next)) return false;
  if (OPENERS.has(prev)) return false;
  if (WORD.test(prev) && WORD.test(next)) return false;
  return true;
}

/**
 * @param {string} text 单个段落的文本（不含换行）
 * @param {{width:number, firstWidth?:number, charAdv:(ch:string)=>number, tracking?:number}} opts
 *   width 为正文最大行宽；firstWidth 为首行可用宽度（已扣掉缩进）
 * @returns {Array<{text:string, width:number}>} 逐行文本与自然宽度（含字距）
 */
export function breakLines(text, { width, firstWidth = width, charAdv, tracking = 0 }) {
  const chars = Array.from(String(text));
  const lines = [];
  let start = 0;

  while (start < chars.length) {
    const maxW = lines.length === 0 ? firstWidth : width;
    let end = start;
    let acc = 0;
    let lastAllowed = -1;

    while (end < chars.length) {
      const adv = charAdv(chars[end]) + (end > start ? tracking : 0);
      if (acc + adv > maxW + 0.5 && end > start) break;
      acc += adv;
      end += 1;
      if (end < chars.length && canBreak(chars[end - 1], chars[end])) lastAllowed = end;
    }

    // 行尾若落在禁则边界（如收尾标点将被顶到下一行），退回到最近一个合法断点；
    // 整段没有任何合法断点（超长拉丁串）时才硬切。
    let cut = end;
    if (end < chars.length && !canBreak(chars[end - 1], chars[end])) {
      cut = lastAllowed > start ? lastAllowed : end;
    }

    let a = start;
    let b = cut;
    while (a < b && isSpace(chars[a])) a += 1;
    while (b > a && isSpace(chars[b - 1])) b -= 1;
    if (b > a) {
      const lineChars = chars.slice(a, b);
      let w = 0;
      for (let i = 0; i < lineChars.length; i += 1) w += charAdv(lineChars[i]) + (i ? tracking : 0);
      lines.push({ text: lineChars.join(''), width: w });
    }

    start = cut;
    // 行首空白（含全角空格）不进入下一行
    while (start < chars.length && isSpace(chars[start])) start += 1;
  }

  return lines;
}

/** 按逐字宽度求一段文字的自然宽度（与 breakLines 的 width 口径一致）。 */
export function textWidth(text, { charAdv, tracking = 0 }) {
  let w = 0;
  Array.from(String(text)).forEach((ch, i) => {
    w += charAdv(ch) + (i ? tracking : 0);
  });
  return w;
}
