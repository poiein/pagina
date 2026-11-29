// Pagina · 渲染 Worker（docs §5.4 / §7.1）
// 只接收「已经排好版的绘制指令」，不重新换行、不重新分页；像素绘制全部在 Worker 内完成，
// 主线程只负责预览缩放与下载。字体必须在 Worker 内显式注册，否则会回退系统字体。
import { FONT_FILES } from '../config.js';
import { concatPng, renderJob } from './paint.js';
import { PngStitcher } from './stitch.js';

const stitchers = new Map();

/** 字体偶发拉取失败时重试，避免一次网络抖动让整页降级为系统字体。 */
async function loadFont({ family, weight, url }) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`字体加载失败：${url}`);
      const face = new FontFace(family, await res.arrayBuffer(), { weight, style: 'normal' });
      await face.load();
      self.fonts.add(face);
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastErr;
}

const ready = (async () => {
  try {
    await Promise.all(FONT_FILES.map(loadFont));
    postMessage({ type: 'ready', ok: true });
  } catch (err) {
    postMessage({ type: 'ready', ok: false, error: String(err?.message || err) });
  }
})();

self.onmessage = async (event) => {
  const job = event.data;
  if (!job || !job.id) return;
  try {
    await ready;
    if (job.type === 'render') {
      const { canvas, outW, outH, texture } = await renderJob(job.job);
      const blob = await canvas.convertToBlob({
        type: job.format || 'image/png',
        quality: job.quality,
      });
      postMessage({ id: job.id, ok: true, blob, outW, outH, texture });
      return;
    }
    if (job.type === 'concat') {
      const blob = await concatPng(job);
      postMessage({ id: job.id, ok: true, blob, outW: job.width, outH: job.height });
      return;
    }
    if (job.type === 'stitchOpen') {
      const stitcher = new PngStitcher({ width: job.width, totalH: job.totalH });
      await stitcher.open();
      stitchers.set(job.session, stitcher);
      postMessage({ id: job.id, ok: true });
      return;
    }
    if (job.type === 'stitchStrip') {
      const stitcher = stitchers.get(job.session);
      if (!stitcher) throw new Error('拼接会话不存在或已结束');
      const { canvas } = await renderJob(job.job);
      await stitcher.addStrip(canvas);
      postMessage({ id: job.id, ok: true, rows: stitcher.rows });
      return;
    }
    if (job.type === 'stitchClose') {
      const stitcher = stitchers.get(job.session);
      stitchers.delete(job.session);
      if (!stitcher) throw new Error('拼接会话不存在或已结束');
      const blob = await stitcher.close();
      postMessage({ id: job.id, ok: true, blob, outW: stitcher.width, outH: stitcher.totalH });
      return;
    }
    if (job.type === 'stitchAbort') {
      const stitcher = stitchers.get(job.session);
      stitchers.delete(job.session);
      await stitcher?.abort();
      postMessage({ id: job.id, ok: true });
      return;
    }
    throw new Error(`未知渲染任务：${job.type}`);
  } catch (err) {
    postMessage({ id: job.id, ok: false, error: String(err?.message || err) });
  }
};
