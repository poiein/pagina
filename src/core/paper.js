// Pagina · 底图（纸面）预设（docs §二：core/paper.js）
//
// 一张纯白平面 + 五张取材 papertexture/ 的实拍，实拍离线处理成 3:4 材质贴图
// （见 src/assets/paper/ 与 ASSETS.md）。
// 这里只提供「预设 → 采样参数」的纯数据：像素绘制全部在 render/worker.js 完成，
// 因此纸面不再生成任何 CSS 背景，也不会把图片写进业务逻辑。
import { PAPERS, PAPER_DEFAULT, PAPER_IMG_RATIO } from '../config.js';

export const paperIds = PAPERS.map((p) => p.id);

/** 取预设；未知 id 回落默认值，保证渲染永不因配置漂移而拿不到纸面。 */
export function paperPreset(id) {
  return PAPERS.find((p) => p.id === id) || PAPERS.find((p) => p.id === PAPER_DEFAULT);
}

/** 贴图 URL；纯白预设没有贴图，返回 null。Worker 直接从 job 里拿地址，不写死。 */
export const paperImage = (preset) => preset.img || null;

/** 贴图的基础平铺尺寸：宽度 = 页宽 × scale，高度按 3:4；纯白预设返回 null。 */
export function paperTileSize(preset, pageWidth) {
  if (!preset.img) return null;
  const w = Math.round(pageWidth * (preset.scale || 1));
  return { w, h: Math.round(w / PAPER_IMG_RATIO) };
}

/** 纸面上的文字色板 → 页面 CSS 变量（界面 chips / 输入框取色，不参与导出）。 */
export const pageInkVars = (preset) => ({
  '--paper-ink': preset.ink,
  '--paper-ink-soft': preset.inkSoft,
  '--paper-ink-faint': preset.inkFaint,
  '--paper-line': preset.line,
  '--paper-rule': preset.rule,
});
