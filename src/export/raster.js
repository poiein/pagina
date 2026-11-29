// Pagina · 渲染 Worker 客户端（主线程）
// 主线程只做两件事：把排版计划里的窗口 + 纸面参数打包成 job，接收 Blob 显示 / 下载。
// 所有像素绘制都在 render/worker.js 内完成，主线程不再栅格化 DOM，也不阻塞输入。
import { CANVAS_LIMITS, TEXT, TEXTURE } from '../config.js';

/** 导出用的本地运行记录（不参与业务逻辑，供 window.__pagina 排查）。 */
export const telemetry = { lastBlob: null, lastError: null, ready: false, texture: null };

let worker = null;
let readyPromise = null;
let seq = 0;
let chain = Promise.resolve();
const pending = new Map();

function failAll(err) {
  pending.forEach(({ reject }) => reject(err));
  pending.clear();
}

function getWorker() {
  if (worker) return worker;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new Error(TEXT.workerUnsupported);
  }
  worker = new Worker(new URL('../render/worker.js', import.meta.url), { type: 'module' });
  readyPromise = new Promise((resolve, reject) => {
    const onReady = (e) => {
      if (e.data?.type !== 'ready') return;
      worker.removeEventListener('message', onReady);
      if (e.data.ok) {
        telemetry.ready = true;
        resolve();
      } else {
        reject(new Error(e.data.error || TEXT.workerUnsupported));
      }
    };
    worker.addEventListener('message', onReady);
  });
  readyPromise.catch(() => {});
  worker.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.type === 'ready') return;
    const slot = pending.get(msg.id);
    if (!slot) return;
    pending.delete(msg.id);
    if (msg.ok) slot.resolve(msg);
    else slot.reject(new Error(msg.error || '渲染失败'));
  });
  worker.addEventListener('error', (e) => {
    const err = new Error(e.message || '渲染 Worker 异常');
    telemetry.lastError = err.message;
    failAll(err);
  });
  return worker;
}

/** 初始化 Worker（加载字体）；重复调用返回同一个 Promise。 */
export function initRenderer() {
  getWorker();
  return readyPromise;
}

export const rendererSupported = () =>
  typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

function post(message) {
  return new Promise((resolve, reject) => {
    const id = (seq += 1);
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ ...message, id });
    } catch (err) {
      pending.delete(id);
      reject(err);
    }
  });
}

/** 渲染任务串行执行：避免同时开多张大画布把内存顶爆。 */
function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

const paperData = (p) => ({
  top: p.top,
  bottom: p.bottom,
  sheen: p.sheen,
  vignette: p.vignette,
  skin: p.skin,
  img: p.img || null,
  scale: p.scale || 1,
});

/** 预览栅格倍率：按屏幕像素密度取，兼顾清晰度与内存。 */
export function previewRatio() {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  return Math.min(2, Math.max(1, dpr)) * TEXTURE.previewRatio;
}

function jobBase(plan, win, ratio) {
  return {
    width: win.width,
    ratio,
    totalH: plan.totalH,
    paper: paperData(plan.c.paper),
    ops: win.ops,
    seed: TEXTURE.seed,
    cell: TEXTURE.cell,
    amplitude: TEXTURE.amplitude,
    textureMode: TEXTURE.mode[plan.mode] || 'warp',
  };
}

function windowJob(plan, index, ratio) {
  const win = plan.windows[index];
  if (!win) throw new Error(`窗口越界：${index}`);
  return { ...jobBase(plan, win, ratio), height: win.height, originY: win.originY };
}

/** 该倍率下单张画布最多能画多少 CSS 高度（宽度已定）。 */
export function maxSliceCssHeight(width, ratio) {
  const bySide = Math.floor(CANVAS_LIMITS.maxSide / ratio);
  const byArea = Math.floor(CANVAS_LIMITS.maxArea / (width * ratio * ratio));
  return Math.max(1, Math.min(bySide, byArea));
}

async function renderWindow(plan, index, ratio, format, quality) {
  await initRenderer();
  const msg = await post({
    type: 'render',
    format,
    quality,
    job: windowJob(plan, index, ratio),
  });
  telemetry.texture = msg.texture;
  return msg;
}

/**
 * 预览图：有纸纹时用 WebP 压缩，缩略显示足够清晰；
 * 纯白纸面改用 PNG —— 大片纯色在逐段 WebP 编码下容易出现轻微色阶差，纯白最显眼。
 */
export const renderPreviewBlob = (plan, index, ratio) =>
  enqueue(async () => {
    const format = plan.c.paper.img ? 'image/webp' : 'image/png';
    return (await renderWindow(plan, index, ratio, format, 0.92)).blob;
  });

/** 导出图：PNG 无损，尺寸由调用方按画布上限夹紧。 */
export const renderPng = (plan, index, ratio) =>
  enqueue(async () => (await renderWindow(plan, index, ratio, 'image/png')).blob);

/** 是否具备流式 PNG 拼接能力（超出画布上限时改为 Worker 内整图编码）。 */
export const stitchSupported = () => typeof CompressionStream !== 'undefined';

let stitchSession = 0;

/**
 * 超出 Canvas 单张上限的长图：逐段把画布像素交给 Worker 内的 PNG 编码器，
 * 最终得到一张完整长图，不创建超高画布，也不重新排版。
 * @param {(done:number, total:number)=>void} [onProgress]
 */
export function renderStitchedPng(plan, ratio, onProgress) {
  return enqueue(async () => {
    await initRenderer();
    if (!stitchSupported()) throw new Error(TEXT.stitchUnsupported);
    const pageW = plan.box.pageW;
    const outW = Math.round(pageW * ratio);
    const totalH = plan.windows.reduce((sum, w) => sum + Math.round(w.height * ratio), 0);
    const session = (stitchSession += 1);
    const total = plan.windows.length;
    await post({ type: 'stitchOpen', session, width: outW, totalH });
    try {
      // 单张画布放不下整条窗口时，继续纵向切小块交给同一条 PNG 流；
      // 切点沿用全局坐标，纹理与字形跨块连续。
      const sliceH = maxSliceCssHeight(pageW, ratio);
      for (let i = 0; i < total; i += 1) {
        const win = plan.windows[i];
        for (let from = 0; from < win.height; from += sliceH) {
          const to = Math.min(win.height, from + sliceH);
          await post({
            type: 'stitchStrip',
            session,
            job: { ...jobBase(plan, win, ratio), height: to - from, originY: win.originY + from },
          });
        }
        onProgress?.(i + 1, total);
      }
      const msg = await post({ type: 'stitchClose', session });
      return { blob: msg.blob, outW: msg.outW, outH: msg.outH };
    } catch (err) {
      await post({ type: 'stitchAbort', session }).catch(() => {});
      throw err;
    }
  });
}

/** 多条带在 Worker 内拼接成一张；返回 PNG Blob。 */
export function concatPngs(parts, width, height) {
  return enqueue(async () => {
    await initRenderer();
    const msg = await post({ type: 'concat', parts, width, height });
    return msg.blob;
  });
}

/** 清晰度倍率兜底：单边、面积都不得越过画布上限。 */
export function clampRatio(w, h, user) {
  if (!w || !h) return 1;
  const side = Math.floor(CANVAS_LIMITS.maxSide / Math.max(w, h));
  const area = Math.floor(Math.sqrt(CANVAS_LIMITS.maxArea / (w * h)));
  return Math.max(1, Math.min(user, side, area));
}

/** 拼接后能否塞进单张画布。 */
export function fitsSingleCanvas(w, h) {
  return w <= CANVAS_LIMITS.maxSide && h <= CANVAS_LIMITS.maxSide && w * h <= CANVAS_LIMITS.maxArea;
}
