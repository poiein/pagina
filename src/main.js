// Pagina · 入口装配层
// 只做三件事：绑定输入 → 状态、把「状态变化」翻成「重新排版」、把排版计划交给预览 / 导出。
// 具体算法在 core/，DOM 构造在 render/，栅格化在 export/，本文件不含排版逻辑。
import {
  BODY_FONTS,
  DENSITY,
  LEADING,
  MODE_LIST,
  MODES,
  PAPERS,
  STITCH,
  TEXT,
  UI,
} from './config.js';
import { store } from './state.js';
import { buildDocument, countChars } from './core/doc-model.js';
import { createCtx } from './core/templates.js';
import { contentBox, planDocument } from './core/layout.js';
import { createCanvasMetrics } from './core/text-metrics.js';
import { disposePreview, kickPreview, renderPreview, rescale } from './render/preview.js';
import { exportPlan } from './export/exporter.js';
import {
  clampRatio,
  fitsSingleCanvas,
  initRenderer,
  stitchSupported,
  telemetry,
} from './export/raster.js';
import { downloadBlob } from './export/download.js';
import { importFile } from './io/importer.js';
import * as ui from './ui.js';

/** 当前排版产物：plan 供预览与导出共用，doc 供文案与校验口径。 */
let plan = null;
let doc = null;
let metrics = null;
let previewErrorShown = false;
let rendererError = null;
let stitchArmed = false;

/**
 * 长图整图提醒：超过画布单张上限时返回整图尺寸与分段数；
 * 像素数超过安全线时标记 tooLarge（不允许拼接）。分页模式永远返回 null。
 */
function longModeAdvice() {
  const s = store.get();
  if (!plan || plan.mode !== MODES.long.id || !doc?.charCount) return null;
  const pageW = plan.box.pageW;
  const maxWinH = plan.windows.reduce((m, w) => Math.max(m, w.height), 1);
  // 能流式拼接时按用户选的清晰度整图输出；否则只能受单张画布倍率限制。
  const ratio = stitchSupported() ? s.ratio : clampRatio(pageW, maxWinH, s.ratio);
  const outW = Math.round(pageW * ratio);
  const outH = plan.windows.reduce((sum, w) => sum + Math.round(w.height * ratio), 0);
  if (fitsSingleCanvas(outW, outH)) return null;

  const pixels = outW * outH;
  return {
    ratio,
    segments: plan.windows.length,
    outW,
    outH,
    pixels,
    tooLarge: pixels > STITCH.maxPixels,
  };
}

/** 重排 / 换清晰度后重新评估整图提醒，并撤销上一次的拼接确认。 */
function syncLongAdvice() {
  stitchArmed = false;
  ui.setDownloadLabel(store.get().mode);
}

/** 重新排版：解析 → 度量 → 分页 → 渲染预览 → 校验，任何一步出错都如实反馈。 */
function relayout() {
  const s = store.get();
  doc = buildDocument(s);
  ui.reportChars(doc.charCount);
  ui.reportGlyphs(s.text, s.bodyFont);
  ui.setDownloadLabel(s.mode);
  ui.setPaperNote(s.paper.note);

  const stage = ui.$('stage');
  if (!doc.hasContent) {
    disposePreview();
    plan = null;
    ui.showEmptyStage();
    ui.clearCount();
    syncLongAdvice();
    return;
  }

  try {
    const box = contentBox(s.mode);
    const c = createCtx({
      pageWidth: box.pageW,
      density: s.density,
      leading: s.leading,
      paper: s.paper,
      bodyFont: s.bodyFont,
    });
    plan = planDocument(doc.blocks, {
      mode: s.mode,
      c,
      metrics,
      expectedBody: doc.body,
      meta: doc.meta,
    });
    previewErrorShown = false;
    const { checks } = renderPreview(plan, {
      meta: doc.meta,
      stage,
      onError: (err) => {
        if (previewErrorShown) return;
        previewErrorShown = true;
        telemetry.lastError = err.message;
        ui.setStatus(TEXT.failed(err.message), true);
      },
    });
    ui.reportCount(plan.count);
    const bad = checks.find((c) => !c.ok);
    if (bad) ui.setStatus(TEXT.checkFail(`（${bad.name}）`), true);
    syncLongAdvice();
  } catch (err) {
    // 分页 / 完整性断言失败时绝不留半张预览图误导用户
    disposePreview();
    plan = null;
    ui.showEmptyStage();
    ui.clearCount();
    syncLongAdvice();
    ui.setStatus(`⚠ ${err.message}`, true);
    console.error(err);
  }
}

let timer = 0;
const scheduleLayout = () => {
  clearTimeout(timer);
  timer = setTimeout(relayout, UI.debounceMs);
};

function bindControls() {
  ui.buildRatioOptions(2);
  ui.buildChips(ui.$('modes'), MODE_LIST, (it) => store.get().mode === it.id, (it) => store.set({ mode: it.id }));
  ui.buildChips(
    ui.$('bodyFont'),
    BODY_FONTS,
    (it) => store.get().bodyFont === it,
    (it) => {
      store.set({ bodyFont: it });
      ui.reportFontReadiness();
    },
  );
  ui.buildChips(ui.$('density'), DENSITY, (it) => store.get().density === it, (it) => store.set({ density: it }));
  ui.buildChips(ui.$('leading'), LEADING, (it) => store.get().leading === it, (it) => store.set({ leading: it }));
  const paperBox = ui.$('paper');
  ui.buildChips(paperBox, PAPERS, (it) => store.get().paper === it, (it) => store.set({ paper: it }));
  ui.paintPaperChips(paperBox, PAPERS);
}

async function onDownload() {
  if (!plan) {
    ui.setStatus(TEXT.needInput);
    return;
  }
  const advice = longModeAdvice();
  if (advice?.tooLarge) {
    ui.setStatus(TEXT.stitchTooLarge(advice), true);
    return;
  }
  // 整图拼接耗时较长且可能生成超大图片，先要一次明确确认
  if (advice && !stitchArmed) {
    stitchArmed = true;
    ui.setDownloadLabel(store.get().mode, true);
    ui.setStatus(TEXT.stitchConfirm(advice.segments));
    return;
  }
  ui.setBusy(true);
  try {
    if (rendererError) throw rendererError;
    await exportPlan(plan, {
      meta: doc.meta,
      ratio: store.get().ratio,
      report: (t) => ui.setStatus(t),
      // 触屏设备先展示成品再保存；桌面端沿用直接下载。
      deliver: (blob, name) =>
        window.matchMedia('(pointer: coarse)').matches
          ? ui.showResult({ blob, name })
          : downloadBlob(blob, name),
    });
    ui.setStatus('');
  } catch (err) {
    telemetry.lastError = err.message;
    console.error(err);
    ui.setStatus(TEXT.failed(err.message), true);
  } finally {
    stitchArmed = false;
    ui.setDownloadLabel(store.get().mode);
    ui.setBusy(false);
  }
}

function showPreview() {
  ui.setView('preview');
  window.scrollTo(0, 0);
  requestAnimationFrame(() => rescale(ui.$('stage')));
}

async function onFile(file) {
  if (!file) return;
  if (store.get().text.trim() && !window.confirm(TEXT.confirmReplace)) {
    ui.setStatus(TEXT.canceled);
    return;
  }
  ui.setBusy(true);
  ui.setStatus(TEXT.importing(file.name));
  try {
    const res = await importFile(file);
    const prev = store.get();
    const title = prev.title.trim() ? prev.title : res.meta.title;
    const author = prev.author.trim() ? prev.author : res.meta.author;
    ui.setInputs({ title, author, text: res.text });
    ui.setSource(`${res.fileName} · 本地解析`);
    store.set({ text: res.text, title, author });
    ui.setStatus(TEXT.imported(res.fileName, countChars(res.text)));
    showPreview();
  } catch (err) {
    console.error(err);
    ui.setStatus(err.message, true);
  } finally {
    ui.setBusy(false);
  }
}

function onFileError(err) {
  ui.setStatus(err?.message || String(err), true);
}

function bindInputs() {
  const map = { input: 'text', workTitle: 'title', author: 'author' };
  Object.entries(map).forEach(([id, key]) => {
    ui.$(id).addEventListener('input', (e) => store.set({ [key]: e.target.value }));
  });
  ui.$('ratio').addEventListener('change', () => {
    store.set({ ratio: ui.readRatio() });
    syncLongAdvice();
  });
  ui.$('btnDownload').addEventListener('click', onDownload);
  ui.$('btnDownloadPreview').addEventListener('click', onDownload);
  ui.bindImport({ onFile, onError: onFileError });
  ui.bindTabs((view) => {
    if (view === 'preview') {
      window.scrollTo(0, 0);
      requestAnimationFrame(() => {
        rescale(ui.$('stage'));
        kickPreview();
      });
    } else {
      window.scrollTo(0, 0);
    }
  });
  // 视口变化只重算预览缩放比例：排版与页面尺寸都不变，没必要重新分页
  window.addEventListener('resize', () => rescale(ui.$('stage')));
}

/** 首轮字体加载失败时后台继续重试；恢复后重建度量并重排，避免长期停留在回退字体。 */
function watchFontRecovery() {
  let tries = 0;
  const retry = async () => {
    tries += 1;
    if (tries > 5) return;
    await ui.loadFonts(store.get().text);
    if (ui.fontsReady()) {
      metrics = createCanvasMetrics();
      ui.reportFontReadiness();
      relayout();
      return;
    }
    setTimeout(retry, Math.min(1500 * tries, 6000));
  };
  setTimeout(retry, 1200);
}

async function init() {
  bindControls();
  bindInputs();
  store.set({ ...ui.readInputs(), ratio: ui.readRatio() });
  store.subscribe(({ affectsLayout }) => {
    if (affectsLayout) scheduleLayout();
  });
  ui.showEmptyStage();
  // 字体就绪后再首测，避免 fallback 度量导致换行偏移；失败时仍先出图并后台重试
  const fontsOk = await ui.loadFonts(store.get().text);
  metrics = createCanvasMetrics();
  ui.reportFontReadiness();
  if (!fontsOk) watchFontRecovery();
  try {
    await initRenderer();
  } catch (err) {
    rendererError = err;
    ui.setStatus(err.message || TEXT.workerUnsupported, true);
  }
  relayout();
}

// 本地排查用（不参与业务逻辑）：window.__pagina.store / .plan / .telemetry
window.__pagina = {
  store,
  get plan() {
    return plan;
  },
  get doc() {
    return doc;
  },
  telemetry,
};

init();
