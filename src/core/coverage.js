// Pagina · 字形覆盖检测（缺字策略）
// 子集边界见 tools/build-fonts.py 与 LICENSES.md；coverage.json 是构建产物。
// 策略：正文缺字 → 显式告警（不静默替换）；标题缺字 → 整块改用正文字体渲染，
// 保证同一张图里不混入系统字体（视觉一致性优先于「必须是源流」）。
import coverage from '../fonts/coverage.json' with { type: 'json' };

const HEAD_RANGES = coverage.heading;
const BODY_RANGES = coverage.body;
const ASCII_LIMIT = 0x2000; // 拉丁 / 标点交给字体回退链处理，不算缺字

/** ranges 为升序不重叠区间数组，二分查找码点是否落入。 */
function inRanges(ranges, cp) {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b] = ranges[mid];
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return true;
  }
  return false;
}

function isSkipChar(ch) {
  const cp = ch.codePointAt(0);
  return cp < ASCII_LIMIT || ch === '\n' || ch === '\r' || ch === '\t';
}

/** 标题 / 章节名能否用源流子集完整渲染。 */
export function headFits(text) {
  for (const ch of String(text)) {
    if (isSkipChar(ch)) continue;
    if (!inRanges(HEAD_RANGES, ch.codePointAt(0))) return false;
  }
  return true;
}

/** 正文里落在子集外的字（去重后返回，供告警使用）。 */
function missingIn(ranges, text) {
  const miss = new Set();
  for (const ch of String(text)) {
    if (isSkipChar(ch)) continue;
    if (!inRanges(ranges, ch.codePointAt(0))) miss.add(ch);
  }
  return [...miss];
}

export const missingBodyGlyphs = (text) => missingIn(BODY_RANGES, text);
export const missingHeadGlyphs = (text) => missingIn(HEAD_RANGES, text);
