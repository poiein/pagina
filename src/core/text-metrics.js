// Pagina · Canvas 字体度量（排版阶段，主线程）
// 换行与落字都基于逐字步进（measureText(ch) + 字距），Worker 渲染时使用同一套字宽模型，
// 因此“量到的行宽”与“画出来的行宽”一致。
export const fontCss = (size, family, weight = '400') => `${weight} ${size}px ${family}`;

export function createCanvasMetrics() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const widths = new Map();
  const boxes = new Map();
  let loadedFont = '';

  const apply = (size, family, weight) => {
    const f = fontCss(size, family, weight);
    if (f !== loadedFont) {
      ctx.font = f;
      loadedFont = f;
    }
  };

  return {
    /** 单字步进宽度（不含字距）。 */
    adv(size, family, ch, weight = '400') {
      apply(size, family, weight);
      const key = `${size}|${family}|${weight}|${ch}`;
      const hit = widths.get(key);
      if (hit !== undefined) return hit;
      const w = ctx.measureText(ch).width;
      widths.set(key, w);
      return w;
    },

    /** 字体上下沿（用于把字形放进行盒的垂直居中位置）。 */
    box(size, family, weight = '400') {
      apply(size, family, weight);
      const key = `${size}|${family}|${weight}`;
      const hit = boxes.get(key);
      if (hit) return hit;
      const m = ctx.measureText('国');
      const ascent = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || size * 0.88;
      const descent = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || size * 0.12;
      const box = { ascent, descent };
      boxes.set(key, box);
      return box;
    },
  };
}

/** 行盒内基线的偏移：字形在行高内垂直居中（与 CSS line-height 的观感一致）。 */
export function baselineIn(lineH, box) {
  return (lineH - (box.ascent + box.descent)) / 2 + box.ascent;
}
