// Pagina · 下载与打包
// 产物只有两类：长文（单张 PNG 或超限时的连续分段）与分页（逐页 PNG 打包 ZIP）。
import JSZip from 'jszip';
import { EXPORT, UI } from '../config.js';

/** 文件名安全化：去掉路径非法字符与空白，限长，避免标题带 emoji / 标点时下载失败。 */
export function safeBase(title) {
  const safe = String(title || '')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .slice(0, UI.fileNameMax);
  return safe || UI.fallbackName;
}

export const fileName = (base, suffix, ext) => `pagina-${base}-${suffix}.${ext}`;

export function download(href, name) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  return name;
}

/** Blob → 下载（对象 URL 在浏览器开始读取后再回收）。 */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  download(url, name);
  setTimeout(() => URL.revokeObjectURL(url), EXPORT.revokeDelayMs);
  return name;
}

/** PNG Blob → ZIP Blob（JSZip 直接接收二进制，不再二次 base64 编码）。 */
export async function zipBlob(entries) {
  const zip = new JSZip();
  entries.forEach((e) => zip.file(e.name, e.data, { binary: true }));
  return zip.generateAsync({ type: 'blob' });
}

/** 分页页名（补零保排序）与长文分段名（按导出顺序）。 */
export const pageSuffix = (label, i) =>
  `${label}-第${String(i + 1).padStart(EXPORT.pageNamePad, '0')}页`;
export const stripSuffix = (label, i) => `${label}-第${i + 1}段`;
