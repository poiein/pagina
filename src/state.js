// Pagina · 应用状态（唯一可变源）
// 这里只管数据：不碰 DOM、不做排版。DOM 读写与事件绑定在 ui.js / main.js。
import { BODY_FONTS, BODY_FONT_DEFAULT, DENSITY, LEADING, MODES, PAPERS, PAPER_DEFAULT } from './config.js';

const DEFAULTS = () => ({
  mode: MODES.long.id,
  bodyFont: BODY_FONTS.find((f) => f.id === BODY_FONT_DEFAULT), // 与字号 / 行距一致：存选项对象
  density: DENSITY[1],
  leading: LEADING[1],
  paper: PAPERS.find((p) => p.id === PAPER_DEFAULT), // 存预设对象，不存 id
  ratio: 2,
  title: '', // 作品标题（题头区 + 页脚 + 文件名）
  author: '', // 署名
  text: '', // 正文原文（逐字保留，不在状态里做任何改写）
});

// 影响成品图内容的字段：任一变化就要重新出图（底图虽不改度量，也必须重画）；
// ratio 只影响导出像素倍率，不参与重排。
const LAYOUT_KEYS = ['mode', 'bodyFont', 'density', 'leading', 'paper', 'title', 'author', 'text'];

export function createStore(init = {}) {
  let state = { ...DEFAULTS(), ...init };
  const listeners = new Set();

  return {
    get: () => state,
    /** 写入变化并通知订阅者；无实际变化时不触发（避免重复排版）。 */
    set(patch) {
      const changed = [];
      for (const [k, v] of Object.entries(patch)) {
        if (state[k] !== v) {
          state[k] = v;
          changed.push(k);
        }
      }
      if (!changed.length) return false;
      const affectsLayout = changed.some((k) => LAYOUT_KEYS.includes(k));
      listeners.forEach((fn) => fn({ changed, affectsLayout, state }));
      return true;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export const store = createStore();
