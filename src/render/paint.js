// Pagina · Canvas 绘制（只在 Worker 内运行，docs §5.4 / §7.1）
//
// 纸面：确定性哈希「扫描线瓦片」偏移采样。
// 每条输出扫描线（1 CSS px 高）按全局 y 求一个平滑扰动，再从底片上取 1 px 高的横条，
// 横向再按同一扰动场偏移 → 相邻扫描线来自底片不同位置，彻底打破 1350px 平铺周期；
// 长图分片只是同一组全局坐标的窗口，分片之间天然连续，不存在接缝。
// 噪声是整数哈希 + 平滑插值，同一全局坐标永远得到同一偏移；全程没有 Math.random。
//
// 文字：逐字 / 行绘制都在这里完成；坐标、字号、字距已由排版层算好，这里不再换行。
import { TYPEFACE } from '../config.js';
import { fontCss } from '../core/text-metrics.js';

const bitmaps = new Map();

/** 32 位整数哈希（FNV / xxHash 混合常数）。 */
function hash32(x, y, seed) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ (seed | 0);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const unit = (x, y, seed) => hash32(x, y, seed) / 4294967296;
const smooth = (t) => t * t * (3 - 2 * t);

/** 一维值噪声：格子内平滑插值，输出 [-1, 1]；t 用全局坐标 / cell 缩放。 */
function noise1(t, seed, channel) {
  const i = Math.floor(t);
  const f = t - i;
  const a = unit(i, channel, seed) * 2 - 1;
  const b = unit(i + 1, channel, seed) * 2 - 1;
  return a + (b - a) * smooth(f);
}

const mod = (n, m) => ((n % m) + m) % m;

/** 扫描线扰动：与绘制完全同一套哈希，供测试直接验证确定性与连续性。 */
export function rowOffset(gy, { seed, cell, amplitude, srcPerCss = 1 }) {
  const t = gy / cell;
  return {
    x: noise1(t + 0.37, seed, 11) * amplitude * srcPerCss,
    y: noise1(t + 0.71, seed, 23) * amplitude * srcPerCss,
  };
}

async function loadBitmap(url) {
  if (!url) return null;
  if (!bitmaps.has(url)) {
    bitmaps.set(
      url,
      (async () => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`底图加载失败：${res.status}`);
        return createImageBitmap(await res.blob());
      })(),
    );
  }
  try {
    return await bitmaps.get(url);
  } catch (err) {
    console.warn(err);
    return null;
  }
}

function fillLinear(ctx, { paper, width, height, originY, totalH }) {
  const g = ctx.createLinearGradient(0, -originY, 0, totalH - originY);
  g.addColorStop(0, paper.top);
  g.addColorStop(1, paper.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}

/** 椭圆径向渐变：在缩放后的坐标系里画单位圆，避免 CSS 百分比的近似误差。 */
function fillElliptic(ctx, { cx, cy, rx, ry, width, height, originY, stops }) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  stops.forEach(([at, color]) => g.addColorStop(at, color));
  ctx.fillStyle = g;
  const x = (0 - cx) / rx;
  const y = (0 - cy) / ry;
  ctx.fillRect(x, y, width / rx, height / ry);
  ctx.restore();
}

function paintSheen(ctx, env) {
  const { paper, width, originY, totalH } = env;
  if (!paper.sheen) return;
  fillElliptic(ctx, {
    cx: width / 2,
    cy: -originY,
    rx: width * 0.575,
    ry: Math.max(totalH * 0.7, 1),
    width,
    height: env.height,
    originY,
    stops: [
      [0, `rgba(255,255,255,${paper.sheen})`],
      [0.62, 'rgba(255,255,255,0)'],
      [1, 'rgba(255,255,255,0)'],
    ],
  });
}

function paintVignette(ctx, env) {
  const { paper, width, originY, totalH } = env;
  if (!paper.vignette) return;
  const rgb = paper.skin === 'dark' ? '0,0,0' : '52,52,48';
  fillElliptic(ctx, {
    cx: width / 2,
    cy: totalH * 0.44 - originY,
    rx: width * 0.6,
    ry: Math.max(totalH * 0.42, 1),
    width,
    height: env.height,
    originY,
    stops: [
      [0, 'rgba(0,0,0,0)'],
      [0.52, 'rgba(0,0,0,0)'],
      [1, `rgba(${rgb},${paper.vignette})`],
    ],
  });
}

/**
 * 扫描线采样：每行按全局 y 的哈希扰动从底片取 1px 横条。
 * 纵向偏移用 1 号通道、横向用 2 号通道；振幅随页宽等比缩放。
 */
function paintTexture(ctx, env) {
  const { bitmap, paper, width, height, originY, seed, cell, amplitude } = env;
  if (!bitmap) return false;
  const imgW = bitmap.width;
  const imgH = bitmap.height;
  const scale = paper.scale || 1;
  const tileW = width * scale;
  const srcPerCss = imgW / tileW; // 1 CSS px 对应多少底片像素
  const srcW = width * srcPerCss;
  const baseX = (imgW - srcW) / 2;
  const amp = amplitude * (width / 1080);
  const rows = Math.ceil(height);
  const maxX = Math.max(0, imgW - srcW);

  for (let row = 0; row < rows; row += 1) {
    const gy = originY + row;
    const { x: ox, y: oy } = rowOffset(gy, { seed, cell, amplitude: amp, srcPerCss });
    const sx = Math.min(maxX, Math.max(0, Math.round(baseX + ox)));
    const sy = mod(Math.round(gy * srcPerCss + oy), imgH);
    ctx.drawImage(bitmap, sx, sy, srcW, 1, 0, row, width, 1);
  }
  return true;
}

function charAdvance(ctx, ch) {
  return ctx.measureText(ch).width;
}

/** 行绘制：不换行，只按已算好的字距 / 两端对齐落字。 */
function paintText(ctx, op, originY) {
  const chars = Array.from(op.text);
  if (!chars.length) return;
  const y = op.y - originY;
  const tracking = op.tracking || 0;
  const justify = op.justify && op.maxW;
  ctx.font = fontCss(op.size, op.family, op.weight || '400');
  ctx.fillStyle = op.color;
  ctx.textBaseline = op.base || 'alphabetic';
  ctx.textAlign = 'left';
  if (!justify && !tracking) {
    const total = ctx.measureText(op.text).width;
    const x =
      op.align === 'center' ? op.x - total / 2 : op.align === 'right' ? op.x - total : op.x;
    ctx.fillText(op.text, x, y);
    return;
  }

  const widths = chars.map((ch) => charAdvance(ctx, ch));
  const natural = widths.reduce((s, w) => s + w, 0) + tracking * (chars.length - 1);
  let step = tracking;
  if (justify && chars.length > 1 && op.maxW > natural) {
    step += (op.maxW - natural) / (chars.length - 1);
  }
  const total = natural + (justify && chars.length > 1 && op.maxW > natural ? op.maxW - natural : 0);
  let x = op.align === 'center' ? op.x - total / 2 : op.align === 'right' ? op.x - total : op.x;
  chars.forEach((ch, i) => {
    ctx.fillText(ch, x, y);
    x += widths[i] + (i < chars.length - 1 ? step : 0);
  });
}

function paintOps(ctx, ops, originY) {
  ops.forEach((op) => {
    if (op.t === 'rect') {
      ctx.fillStyle = op.color;
      ctx.fillRect(op.x, op.y - originY, op.w, op.h);
    } else if (op.t === 'text') {
      paintText(ctx, op, originY);
    }
  });
}

export async function renderJob(job) {
  const { width, height, ratio, originY = 0, totalH, paper, ops = [] } = job;
  const outW = Math.max(1, Math.round(width * ratio));
  const outH = Math.max(1, Math.round(height * ratio));
  const canvas = new OffscreenCanvas(outW, outH);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('无法创建 2D 画布上下文');
  // 按实际输出像素反推缩放：outH/height 未必等于 ratio（非整数倍预览时尤甚）。
  // 若用 ctx.scale(ratio) 而 outH = round(height*ratio)，画布底部会多出不到 1 个设备像素的
  // 未覆盖区域；alpha:false 的初始黑底会混进末行，在纯白纸面上形成一条深色拼接线。
  ctx.scale(outW / width, outH / height);

  const env = {
    bitmap: null,
    paper,
    width,
    height,
    originY,
    totalH: totalH || height,
    seed: job.seed,
    cell: Math.max(16, job.cell || 520),
    amplitude: job.amplitude || 0,
  };

  fillLinear(ctx, env);
  if (paper.img && job.textureMode !== 'tile') {
    env.bitmap = await loadBitmap(paper.img);
    paintTexture(ctx, env);
  } else if (paper.img) {
    env.bitmap = await loadBitmap(paper.img);
    if (env.bitmap) {
      // 可切换回 drawImage 平铺：分页模式允许，长图默认仍走扰动采样
      const tileW = Math.round(width * (paper.scale || 1));
      const tileH = Math.round(tileW / 0.75);
      const x0 = -Math.round((tileW - width) / 2);
      for (let y = mod(-originY, tileH) - tileH; y < height; y += tileH) {
        ctx.drawImage(env.bitmap, x0, y, tileW, tileH);
      }
    }
  }
  paintSheen(ctx, env);
  paintVignette(ctx, env);
  paintOps(ctx, ops, originY);

  return { canvas, outW, outH, texture: !!env.bitmap };
}

/** 多条带 PNG 在 Worker 内垂直拼接（只用于最终图未超出画布上限的情况）。 */
export async function concatPng({ parts, width, height }) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('无法创建拼接画布');
  let y = 0;
  for (const blob of parts) {
    const bmp = await createImageBitmap(blob);
    ctx.drawImage(bmp, 0, y);
    y += bmp.height;
    bmp.close();
  }
  if (y !== height) throw new Error(`长图拼接高度异常：${y} ≠ ${height}`);
  return canvas.convertToBlob({ type: 'image/png' });
}
