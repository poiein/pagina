// Pagina · 预览装配（docs §二：render/preview.js）
// 预览 = 导出图：Worker 用与导出完全相同的排版计划渲染窗口，这里只负责按比例贴到页面上。
// 页面多时按需渲染（IntersectionObserver），避免一次性解码所有页 / 条带占满内存。
import { MODES, UI } from '../config.js';
import { previewRatio, renderPreviewBlob } from '../export/raster.js';

let active = null;
let resizeObserver = null;

/** 可用宽度 = 舞台内容盒（扣掉左右内边距），且永不放大到超过原始尺寸。 */
function fitScale(w, stage) {
  const cw = stage?.clientWidth || 0;
  let available;
  if (cw > 0) {
    const cs = getComputedStyle(stage);
    available = cw - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2;
  } else {
    available = (typeof window !== 'undefined' ? window.innerWidth : w) - UI.stageGutterPx * 2;
  }
  return Math.min(Math.max(available, 1) / w, 1);
}

function makeWrap(win, scale, index, paperColor) {
  const wrap = document.createElement('div');
  wrap.className = 'scaler';
  wrap.dataset.w = String(win.width);
  wrap.dataset.h = String(win.height);
  wrap.dataset.index = String(index);
  wrap.style.width = `${win.width * scale}px`;
  wrap.style.height = `${win.height * scale}px`;
  wrap.style.backgroundColor = paperColor;
  return wrap;
}

/**
 * 渲染整份排版计划。结构校验已由 core/layout 完成，这里只负责把窗口画出来。
 * @returns {{checks:object[], count:number}}
 */
export function renderPreview(plan, { meta, stage, onError }) {
  if (active) {
    active.io.disconnect();
    active.urls.forEach((url) => URL.revokeObjectURL(url));
  }

  const long = plan.mode === MODES.long.id;
  const col = document.createElement('div');
  col.className = long ? 'pages pages--long' : 'pages';
  // 长图零间距堆叠：列底色铺成整张纸的等比渐变，任何亚像素缝隙都与纸面同色，不露舞台底纹
  if (long) {
    col.style.background = `linear-gradient(${plan.c.paper.top}, ${plan.c.paper.bottom})`;
  }
  const scale = fitScale(plan.box.pageW, stage);
  const ratio = previewRatio();
  const token = Symbol('preview');
  const urls = new Map();

  const wraps = plan.windows.map((win, i) => {
    const wrap = makeWrap(win, scale, i, plan.c.paper.bottom);
    wrap.setAttribute('aria-label', long ? `长图第 ${i + 1} 段` : `第 ${i + 1} 页`);
    col.append(wrap);
    return wrap;
  });

  const draw = async (wrap, index) => {
    if (wrap.dataset.rendered === '1') return;
    wrap.dataset.rendered = '1';
    try {
      const blob = await renderPreviewBlob(plan, index, ratio);
      if (active?.token !== token) return;
      const url = URL.createObjectURL(blob);
      const old = urls.get(index);
      if (old) URL.revokeObjectURL(old);
      urls.set(index, url);
      const img = document.createElement('img');
      img.className = 'sheet-img';
      img.alt = long ? `${meta.title || '长图'}第 ${index + 1} 段` : `第 ${index + 1} 页`;
      img.decoding = 'async';
      img.src = url;
      wrap.textContent = '';
      wrap.append(img);
    } catch (err) {
      if (active?.token !== token) return;
      wrap.dataset.rendered = '';
      wrap.classList.add('scaler--error');
      wrap.textContent = '渲染失败';
      onError?.(err, index);
    }
  };

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const wrap = entry.target;
        draw(wrap, Number(wrap.dataset.index));
      });
    },
    { rootMargin: '900px 0px' },
  );

  stage.textContent = '';
  stage.append(col);
  active = { token, io, urls, wraps, ratio, plan, draw, stage };
  wraps.forEach((wrap) => io.observe(wrap));
  wraps.slice(0, 3).forEach((wrap, i) => draw(wrap, i));

  // 手机端预览面板初始为隐藏（宽度 0），切到预览或旋转屏幕后按真实宽度重排缩放
  if (typeof ResizeObserver !== 'undefined') {
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(() => {
        if (active) rescale(active.stage);
      });
    }
    resizeObserver.observe(stage);
  }

  return { checks: plan.checks, count: plan.windows.length };
}

/** 窗口尺寸变化只重算缩放比例：排版结果没变，不重新换行、不重新分页。 */
export function rescale(stage) {
  stage.querySelectorAll('.scaler').forEach((wrap) => {
    const w = Number(wrap.dataset.w);
    const h = Number(wrap.dataset.h);
    if (!w || !h) return;
    const scale = fitScale(w, stage);
    wrap.style.width = `${w * scale}px`;
    wrap.style.height = `${h * scale}px`;
  });
}

/** 移动端从「编辑」切到「预览」后，补渲染进入视口的前几页。 */
export function kickPreview() {
  if (!active) return;
  active.wraps.slice(0, 3).forEach((wrap, i) => active.draw(wrap, i));
}

/** 清理预览资源（模式切换 / 重新排版时由 renderPreview 自动调用）。 */
export function disposePreview() {
  if (!active) return;
  active.io.disconnect();
  active.urls.forEach((url) => URL.revokeObjectURL(url));
  active = null;
}
