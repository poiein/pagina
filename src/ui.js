// Pagina · 界面层：DOM 读写、控件、状态文案。
// 规则：只有这一层和 main.js 允许碰具体元素 id；core / render / export 都不知道 DOM 的存在。
import { EXPORT, EXPORT_RATIOS, MODES, TEXT, TYPEFACE, UI } from './config.js';
import { missingBodyGlyphs, missingHeadGlyphs } from './core/coverage.js';

export const $ = (id) => document.getElementById(id);

/** 读取用户输入 → 状态补丁（trim 在此发生，core 层拿到的永远是干净值）。 */
export function readInputs() {
  return {
    text: $('input').value,
    title: $('workTitle').value,
    author: $('author').value,
  };
}

export const readRatio = () => Number($('ratio').value) || 2;

/** 导入完成后把内容写回表单（状态由 main.js 统一写入）。 */
export function setInputs({ title, author, text }) {
  if (title !== undefined) $('workTitle').value = title;
  if (author !== undefined) $('author').value = author;
  if (text !== undefined) $('input').value = text;
}

// —— 文案输出 ——
export function setStatus(msg, danger = false) {
  const el = $('status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = danger ? 'var(--color-danger)' : '';
}

export function reportChars(charCount) {
  $('charCount').textContent = TEXT.charCount(charCount);
}

export function setSource(label) {
  $('sourceInfo').textContent = label || '';
}

/** 预览页数只用于移动端标签角标；尺寸与校验细节不占界面文字。 */
export function reportCount(count) {
  setPreviewCount(count);
}

export function clearCount() {
  setPreviewCount(0);
}

export function setPreviewCount(n) {
  const el = $('previewCount');
  if (!el) return;
  el.textContent = n > 0 ? String(n) : '';
}

export function setDownloadLabel(mode, confirmStitch = false) {
  const label = confirmStitch
    ? TEXT.btnConfirmStitch
    : mode === MODES.long.id
      ? TEXT.btnLong
      : TEXT.btnPages;
  for (const id of ['btnDownload', 'btnDownloadPreview']) {
    const el = $(id);
    if (el) el.textContent = label;
  }
}

/** 底图选中项的一句话说明。 */
export function setPaperNote(note) {
  $('paperNote').textContent = note || '';
}

/** 在底图 chip 前加一颗材质色点；纯白预设没有贴图，用纯色圆点表示。 */
export function paintPaperChips(container, papers) {
  papers.forEach((p) => {
    const btn = container.querySelector(`[data-id="${p.id}"]`);
    if (!btn) return;
    btn.classList.add('chip--paper');
    if (p.thumb) btn.style.setProperty('--chip-paper', `url("${p.thumb}")`);
    else btn.classList.add('chip--plain');
  });
}

export function setBusy(busy) {
  for (const id of ['btnDownload', 'btnDownloadPreview', 'btnImport']) {
    const el = $(id);
    if (el) el.disabled = busy;
  }
}

// —— 移动端导出结果 ——
// 手机浏览器里 <a download> 常常没有可见反馈，导出完成后先展示成品本身，
// 再让用户选择系统分享（含“存储图像”）或直接下载。
let resultUrl = '';
let resultFile = null;

const formatSize = (n) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

// 微信内置浏览器的 X5 / WKWebView 不认 blob: 图片，长按「保存图片」常退化为截图；
// data URL 才能被它的长按菜单当作图片资源保存。转换只在本地内存完成。
const isWechat = () => /MicroMessenger|wxwork/i.test(navigator.userAgent);

const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(blob);
  });

function closeResult() {
  const wrap = $('result');
  if (!wrap || wrap.classList.contains('hidden')) return;
  wrap.classList.add('hidden');
  document.body.classList.remove('is-locked');
  const img = $('resultImg');
  if (img) img.removeAttribute('src');
  const url = resultUrl;
  resultUrl = '';
  resultFile = null;
  setTimeout(() => URL.revokeObjectURL(url), EXPORT.revokeDelayMs);
}

function bindResult() {
  const wrap = $('result');
  if (!wrap || wrap.dataset.bound) return;
  wrap.dataset.bound = '1';
  $('resultClose')?.addEventListener('click', closeResult);
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closeResult();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeResult();
  });
}

/** 展示刚导出的文件；PNG 直接显示成品，ZIP 等只给文件名与保存入口。 */
export async function showResult({ blob, name }) {
  const wrap = $('result');
  if (!wrap) return false;
  bindResult();
  const isImage = /\.png$/i.test(name);
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = URL.createObjectURL(blob);
  resultFile = new File([blob], name, {
    type: blob.type || (isImage ? 'image/png' : 'application/octet-stream'),
  });

  // 微信里让长按保存拿到真正的整张导出图：体积可控时改用 data URL，并明确提示保存方式。
  let previewSrc = isImage ? resultUrl : '';
  let hint = isImage ? TEXT.resultHintImage : TEXT.resultHintFile;
  if (isImage && isWechat()) {
    hint = TEXT.resultHintWechat;
    if (blob.size <= EXPORT.wechatDataUrlMaxBytes) {
      try {
        previewSrc = await toDataUrl(blob);
      } catch {
        hint = TEXT.resultHintImage;
      }
    }
  }

  $('resultTitle').textContent = TEXT.resultTitle;
  const img = $('resultImg');
  const preview = $('resultPreview');
  img.onerror = () => preview.classList.add('hidden');
  img.src = previewSrc;
  preview.classList.toggle('hidden', !isImage);
  $('resultName').textContent = `${name} · ${formatSize(blob.size)}`;
  $('resultHint').textContent = hint;

  const dl = $('resultDownload');
  dl.textContent = TEXT.resultDownload;
  dl.href = resultUrl;
  dl.download = name;

  let canShare = false;
  try {
    canShare =
      typeof navigator.canShare === 'function' && navigator.canShare({ files: [resultFile] });
  } catch {
    canShare = false;
  }
  const share = $('resultShare');
  share.textContent = TEXT.resultShare;
  share.classList.toggle('hidden', !canShare);
  share.onclick = async () => {
    try {
      await navigator.share({ files: [resultFile], title: name });
    } catch (err) {
      if (err?.name !== 'AbortError') setStatus(TEXT.resultShareFailed, true);
    }
  };

  wrap.classList.remove('hidden');
  document.body.classList.add('is-locked');
  return true;
}

export function showEmptyStage() {
  const stage = $('stage');
  stage.textContent = '';
  const p = document.createElement('p');
  p.className = 'stage-empty';
  p.textContent = TEXT.stageEmpty;
  stage.append(p);
}

/** 子集外字符必须显式告警，绝不静默替换字形。正文用哪套字体，就按哪套子集检查。 */
export function reportGlyphs(text, bodyFont) {
  const warn = $('warn');
  const useHead = bodyFont?.family === TYPEFACE.head;
  const miss = useHead ? missingHeadGlyphs(text) : missingBodyGlyphs(text);
  if (!miss.length) {
    warn.classList.add('hidden');
    return;
  }
  const max = UI.glyphSampleMax;
  warn.textContent = TEXT.glyphWarn(
    miss.length,
    miss.slice(0, max).join(''),
    miss.length > max ? '…' : '',
    bodyFont?.name,
  );
  warn.classList.remove('hidden');
}

// —— 控件 ——
/** 生成一组 chip 按钮；点击只写状态，重排由状态订阅触发。 */
export function buildChips(container, items, isActive, onPick) {
  container.textContent = '';
  items.forEach((it) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (isActive(it) ? ' chip--active' : '');
    b.textContent = it.name;
    b.dataset.id = it.id;
    b.onclick = () => {
      onPick(it);
      [...container.children].forEach((x) => x.classList.remove('chip--active'));
      b.classList.add('chip--active');
    };
    container.append(b);
  });
}

/** 清晰度选项来自 config，避免文案与取值散落。 */
export function buildRatioOptions(defaultValue) {
  const sel = $('ratio');
  sel.textContent = '';
  EXPORT_RATIOS.forEach((r) => {
    const o = document.createElement('option');
    o.value = String(r.v);
    o.textContent = r.name;
    sel.append(o);
  });
  sel.value = String(defaultValue);
}

// —— 移动端视图 ——
export function setView(view) {
  const app = document.querySelector('.app');
  if (app) app.dataset.view = view;
  const edit = $('tabEdit');
  const preview = $('tabPreview');
  if (edit) {
    edit.classList.toggle('is-active', view === 'edit');
    edit.setAttribute('aria-selected', String(view === 'edit'));
  }
  if (preview) {
    preview.classList.toggle('is-active', view === 'preview');
    preview.setAttribute('aria-selected', String(view === 'preview'));
  }
}

export function bindTabs(onChange) {
  const edit = $('tabEdit');
  const preview = $('tabPreview');
  edit?.addEventListener('click', () => {
    setView('edit');
    onChange?.('edit');
  });
  preview?.addEventListener('click', () => {
    setView('preview');
    onChange?.('preview');
  });
}

// —— 文件导入 ——
/**
 * 绑定选择 / 拖拽 / 粘贴文件。回调只拿到 File，解析与状态写入由 main.js 负责。
 * @param {{onFile:(file:File)=>void, onError:(err:Error)=>void}} handlers
 */
export function bindImport({ onFile, onError }) {
  const fileInput = $('fileInput');
  const wrap = $('editorWrap');
  const editor = $('input');

  const take = (files) => {
    const file = files && files[0];
    if (file) onFile(file);
  };
  const safeTake = (files) => {
    try {
      take(files);
    } catch (err) {
      onError?.(err);
    }
  };

  $('btnImport').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    safeTake(fileInput.files);
    fileInput.value = '';
  });

  let dragDepth = 0;
  const setDrop = (on) => wrap.classList.toggle('is-dragover', on);
  wrap.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth += 1;
    setDrop(true);
  });
  wrap.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  wrap.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) setDrop(false);
  });
  wrap.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    setDrop(false);
    safeTake(e.dataTransfer.files);
  });
  editor.addEventListener('paste', (e) => {
    const files = e.clipboardData?.files;
    if (files && files.length) {
      e.preventDefault();
      safeTake(files);
    }
  });
}

// —— 字体就绪 ——
const PROBE_FAMILIES = ['Pagina Body', 'Pagina Head'];

/** 字体面是否真正可用：比对 FontFaceSet 里已加载的面，避免 check() 在个别内核上的误报。 */
export function fontsReady() {
  const faces = [...document.fonts];
  if (faces.length) {
    const loaded = (family) =>
      faces.some((f) => f.family.replace(/^["']|["']$/g, '') === family && f.status === 'loaded');
    return PROBE_FAMILIES.every(loaded);
  }
  return (
    document.fonts.check(`${TYPEFACE.bodyWeight} ${TYPEFACE.checkPx.body}px "Pagina Body"`) &&
    document.fonts.check(`${TYPEFACE.headWeight} ${TYPEFACE.checkPx.head}px "Pagina Head"`)
  );
}

/**
 * 字体加载完成前不能测量：fallback 度量与真实字体的换行位置不同，
 * 会导致分页结果与导出图不一致（docs §7.4）。
 * 网络抖动时重试一次，返回字体是否真正可用，由调用方决定提示与后台重试。
 */
export async function loadFonts(sampleText) {
  const probe = Array.from(new Set(sampleText || TYPEFACE.probeText))
    .slice(0, TYPEFACE.probeChars)
    .join('');
  const warm = () =>
    Promise.all([
      document.fonts.load(`${TYPEFACE.bodyWeight} ${TYPEFACE.loadPx.body}px "Pagina Body"`, probe),
      document.fonts.load(`${TYPEFACE.headWeight} ${TYPEFACE.loadPx.head}px "Pagina Head"`, probe),
    ]);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await warm();
      await document.fonts.ready;
    } catch (err) {
      console.warn('字体加载异常，将重试或回退系统衬线：', err);
    }
    if (fontsReady()) return true;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 600));
  }
  return false;
}

export function reportFontReadiness() {
  const ok = fontsReady();
  setStatus(ok ? '' : TEXT.fontMissing, !ok);
  return ok;
}
