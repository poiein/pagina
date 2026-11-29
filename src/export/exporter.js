// Pagina · 导出管线（长文 / 分页共用同一份排版计划与同一套 Worker 渲染）
// 预览已经排好的 plan 直接复用；导出只按清晰度重新请求像素，绝不重新换行 / 分页。
import { MODES, STITCH, TEXT } from '../config.js';
import {
  clampRatio,
  concatPngs,
  fitsSingleCanvas,
  renderPng,
  renderStitchedPng,
  stitchSupported,
} from './raster.js';
import {
  downloadBlob,
  fileName,
  pageSuffix,
  safeBase,
  stripSuffix,
  zipBlob,
} from './download.js';

/**
 * 长文：整体放得下就当单张画布导出；放不下但支持流式编码时，
 * 按用户选的清晰度逐条带渲染并拼成一张（条带内部还会再切小，绕开单张画布上限）。
 * 只有环境缺少 CompressionStream 时才退回「连续分段下载」。
 */
export async function exportLong(
  plan,
  { meta, ratio: requested, report, deliver = downloadBlob },
) {
  const { label } = MODES.long;
  const base = safeBase(meta.title);
  const total = plan.windows.length;
  const maxH = plan.windows.reduce((m, w) => Math.max(m, w.height), 1);
  const outW = Math.round(plan.box.pageW * requested);
  const outH = plan.windows.reduce((sum, w) => sum + Math.round(w.height * requested), 0);

  if (fitsSingleCanvas(outW, outH)) {
    const blobs = [];
    for (let i = 0; i < total; i += 1) {
      report(TEXT.statusLongStrip(i + 1, total));
      blobs.push(await renderPng(plan, i, requested));
    }
    report(TEXT.statusStitch);
    const blob = await concatPngs(blobs, outW, outH);
    await deliver(blob, fileName(base, label, 'png'));
    return;
  }

  if (stitchSupported()) {
    if (outW * outH > STITCH.maxPixels) throw new Error(TEXT.stitchTooLarge({ pixels: outW * outH }));
    report(TEXT.statusStitch);
    const stitched = await renderStitchedPng(plan, requested, (i, n) =>
      report(TEXT.statusStitchStrip(i, n)),
    );
    await deliver(stitched.blob, fileName(base, label, 'png'));
    return;
  }

  // 无流式编码能力：只能按单张条带画布的倍率上限分段导出，内容仍完整。
  const ratio = clampRatio(plan.box.pageW, maxH, requested);
  for (let i = 0; i < total; i += 1) {
    report(TEXT.statusLongStrip(i + 1, total));
    const blob = await renderPng(plan, i, ratio);
    await deliver(blob, fileName(base, stripSuffix(label, i), 'png'));
  }
}

/** 分页：逐页渲染 PNG 后打包 ZIP（ZIP 内按页码补零命名，解压即顺序）。 */
export async function exportPages(
  plan,
  { meta, ratio: userRatio, report, deliver = downloadBlob },
) {
  const { label, h } = MODES.pages;
  const ratio = clampRatio(plan.box.pageW, h, userRatio);
  const base = safeBase(meta.title);
  const total = plan.windows.length;
  const entries = [];

  for (let i = 0; i < total; i += 1) {
    report(TEXT.statusPage(i + 1, total));
    const blob = await renderPng(plan, i, ratio);
    entries.push({ name: fileName(base, pageSuffix(label, i), 'png'), data: blob });
  }

  report(TEXT.statusZip);
  const blob = await zipBlob(entries);
  await deliver(blob, fileName(base, label, 'zip'));
}

/** 按 plan.mode 选择长文或分页导出，由 main.js 在导出按钮事件里统一调用。 */
export function exportPlan(plan, opts) {
  return plan.mode === MODES.long.id ? exportLong(plan, opts) : exportPages(plan, opts);
}
