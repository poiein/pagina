// 解析与文档模型测试（node --test）
// 锁住 docs/PRODUCT-SPEC.md「段落口径」三条硬要求，防止后续改动悄悄改语义。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBlocks } from '../src/io/parse-txt.js';
import { buildDocument, bodyText, countChars, isMeta, metaOf } from '../src/core/doc-model.js';

test('原文的一个换行符就是一个段落，空行只作分隔不生成段落', () => {
  const blocks = parseBlocks('第一行\n第二行\n\n\n第三行\n');
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks.map((b) => b.text), ['第一行', '第二行', '第三行']);
  assert.ok(blocks.every((b) => b.type === 'para'));
});

test('相邻行绝不合并（不做软换行折叠）', () => {
  const blocks = parseBlocks('风吹过来\n又停了');
  assert.equal(blocks.length, 2);
  assert.equal(bodyText(blocks), '风吹过来又停了');
});

test('原文行首空白只记为 indent（导入回填用），不改写文本', () => {
  const blocks = parseBlocks('\u3000\u3000缩进段\n普通段\n  半角缩进\n\t制表符缩进');
  assert.deepEqual(blocks.map((b) => b.indent), [true, false, true, true]);
  // 缩进信息只体现在 indent 标记上，文本本身不被改写
  assert.deepEqual(blocks.map((b) => b.text), ['缩进段', '普通段', '半角缩进', '制表符缩进']);
});

test('章节标题识别：Markdown 井号与常见中文写法', () => {
  const blocks = parseBlocks('# 第一章 初至长安\n第二章　夜行\n楔子\n正文开始');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'heading', 'heading', 'para']);
  assert.equal(blocks[0].text, '第一章 初至长安');
  assert.equal(blocks[1].text, '第二章　夜行');
});

test('不误判：以「第X章」开头但有句末标点、或过长的行仍是正文', () => {
  const withPunct = parseBlocks('第一章的故事从这里开始了。');
  assert.equal(withPunct[0].type, 'para');
  const tooLong = parseBlocks(`第一章 ${'夜'.repeat(40)}`);
  assert.equal(tooLong[0].type, 'para');
});

test('CRLF / CR 归一化为 LF，行数不变', () => {
  assert.equal(parseBlocks('甲\r\n乙\r丙').length, 3);
});

test('metaOf 去首尾空白；buildDocument 组装题头与落款', () => {
  assert.deepEqual(metaOf({ title: ' 长安二月雨 ', author: ' 顾青山\t' }), {
    title: '长安二月雨',
    author: '顾青山',
  });
  const input = { text: '正文一段\n正文二段', title: '长安二月雨', author: '顾青山' };
  const long = buildDocument({ ...input, mode: 'long' });
  const pages = buildDocument({ ...input, mode: 'pages' });

  assert.equal(long.blocks[0].type, 'cover');
  assert.equal(long.blocks.at(-1).type, 'end');
  assert.equal(pages.blocks[0].type, 'cover');
  assert.equal(pages.blocks.at(-1).type, 'para', '分页形式不加落款');
  assert.equal(bodyText(long.blocks), bodyText(pages.blocks));
});

test('无标题无署名时不生成题头块', () => {
  const doc = buildDocument({ text: '只有正文', title: '', author: '', mode: 'pages' });
  assert.equal(doc.blocks.length, 1);
  assert.equal(doc.blocks[0].type, 'para');
});

test('字数口径：忽略空白，且不计题头 / 落款文字', () => {
  const doc = buildDocument({ text: '甲 乙\n\n丙\t丁', title: '书名', author: '作者', mode: 'long' });
  assert.equal(doc.charCount, 4);
  assert.equal(countChars(bodyText(doc.blocks)), 4);
  assert.ok(!isMeta({ type: 'para' }));
});

test('空输入：无块、hasContent 为 false（界面据此清空预览）', () => {
  const doc = buildDocument({ text: '  \n\n', title: '书名', author: '', mode: 'long' });
  assert.equal(doc.blocks.length, 0);
  assert.equal(doc.hasContent, false);
});
