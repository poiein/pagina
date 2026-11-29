// Pagina · 统一文档模型（docs §三）
// 输入解析结果 + 作品信息 → 参与排版的内容块序列；本模块纯数据，不碰 DOM。
import { parseBlocks } from '../io/parse-txt.js';
import { MODES } from '../config.js';

/** 题头区 / 落款是装饰性元信息：参与容量计算，但不计入正文完整性比对。 */
export const isMeta = (b) => b.type === 'cover' || b.type === 'end';

/** 去掉所有空白后的正文文本（完整性比对的口径）。 */
export const normalize = (s) => s.replace(/\s+/g, '');

/** 正文（不含元信息块）拼接出的原始文本。 */
export const bodyText = (blocks) =>
  blocks.filter((b) => !isMeta(b)).map((b) => b.text).join('');

/** 界面显示的字数：忽略空白，与完整性口径一致。 */
export const countChars = (text) => String(text).replace(/\s/g, '').length;

/** 空块占位：文档为空时分页仍会产出一个空页，渲染需要真实存在的节点。 */
export const emptyBlock = () => ({ type: 'para', text: '', indent: false });

/** 题头区块：竖排书名 + 竖排署名，作为版面的第一个块参与分页。 */
export function coverBlock({ title, author }) {
  if (!title && !author) return null;
  return { type: 'cover', title, author };
}

/** 长文收尾落款（分页模式不需要，页面已有页脚）。 */
export function endBlock({ title, author }) {
  return { type: 'end', title, author };
}

/**
 * 作品信息归一（题头 / 页脚 / 落款 / 文件名共用同一份）。
 * @param {{title?:string,author?:string}} input
 */
export function metaOf({ title = '', author = '' }) {
  return { title: String(title).trim(), author: String(author).trim() };
}

/**
 * 组装当前排版输入。
 * @param {{text:string,title:string,author:string,mode:string}} input
 * @returns {{blocks:object[], meta:object, body:string, charCount:number, hasContent:boolean}}
 */
export function buildDocument({ text, title, author, mode }) {
  const meta = metaOf({ title, author });
  const body = parseBlocks(text);
  const cover = coverBlock(meta);
  const blocks = body.length ? (cover ? [cover, ...body] : body.slice()) : [];
  if (blocks.length && mode === MODES.long.id) blocks.push(endBlock(meta));
  return {
    blocks,
    meta,
    body: bodyText(blocks),
    charCount: countChars(bodyText(body)),
    hasContent: blocks.length > 0,
  };
}
