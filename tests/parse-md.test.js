// Markdown 导入：只取结构与文字，不把源文件样式带进版式。
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanInline, mdFallbackTitle, parseMarkdown } from '../src/io/parse-md.js';
import { blocksToText, importFile } from '../src/io/importer.js';

const textOf = (blocks) => blocks.map((b) => b.text).join('\n');

test('frontmatter 提供书名 / 作者，章节 H1 不抢作品名', () => {
  const src = [
    '---',
    'title: "长安二月雨"',
    'author: 顾青山',
    '---',
    '## 第一章 雨夜',
    '　　长街的灯次第亮起来。',
  ].join('\n');
  const { blocks, meta, source } = parseMarkdown(src);
  assert.equal(source, 'md');
  assert.deepEqual(meta, { title: '长安二月雨', author: '顾青山' });
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].text, '第一章 雨夜');
  assert.equal(blocks[1].text, '长街的灯次第亮起来。');
  assert.equal(blocks.some((b) => b.text.includes('title:')), false);
});

test('唯一 H1 作为作品名并从正文移除；正文不再重复出现', () => {
  const src = ['# 雨夜书', '', '第一段。', '', '第二段。'].join('\n');
  const { blocks, meta } = parseMarkdown(src);
  assert.equal(meta.title, '雨夜书');
  assert.equal(blocks.length, 2);
  assert.equal(textOf(blocks), '第一段。\n第二段。');
});

test('行内标记只留文字：强调、链接、图片、代码、实体、删除线', () => {
  const src = [
    '**加粗**与*斜体*，还有~~删除~~和 `代码`。',
    '见[长街](https://example.com/a?b=1)与 ![插图](x.jpg)。',
    '&lt;灯&gt; &amp; 雨&nbsp;声，&#x4E00;个字。',
  ].join('\n');
  const { blocks } = parseMarkdown(src);
  assert.equal(blocks[0].text, '加粗与斜体，还有删除和 代码。');
  assert.equal(blocks[1].text, '见长街与。');
  assert.equal(blocks[2].text, '<灯> & 雨 声，一个字。');
  assert.equal(cleanInline('![](a.png)'), '');
});

test('列表 / 引用 / 表格 / Setext 都转成可排版的段落', () => {
  const src = [
    '- 第一项',
    '- 第二项',
    '1. 排序项',
    '',
    '> 引用的一句话。',
    '',
    '| 地名 | 时辰 |',
    '| --- | --- |',
    '| 朱雀门 | 子时 |',
    '',
    '旧年月',
    '---',
  ].join('\n');
  const { blocks } = parseMarkdown(src);
  const texts = blocks.map((b) => b.text);
  assert.ok(texts.includes('· 第一项'));
  assert.ok(texts.includes('1. 排序项'));
  assert.ok(texts.includes('引用的一句话。'));
  assert.ok(texts.includes('地名　时辰'));
  assert.equal(blocks.at(-1).type, 'heading');
  assert.equal(blocks.at(-1).text, '旧年月');
});

test('代码围栏内容不被当成标题 / 列表，空行不生成段落', () => {
  const src = ['```', '# 不是标题', '- 不是列表', '', 'const a = 1;', '```', '正文。'].join('\n');
  const { blocks } = parseMarkdown(src);
  assert.deepEqual(blocks.map((b) => b.type), ['para', 'para', 'para', 'para']);
  assert.equal(blocks[0].text, '# 不是标题');
  assert.equal(blocks.at(-1).text, '正文。');
});

test('「作者：」行提取为署名并移除，「作品：」行提取为书名', () => {
  const src = ['雨夜', '', '作者：顾青山', '作品：长安二月雨', '', '正文。'].join('\n');
  const { blocks, meta } = parseMarkdown(src);
  assert.deepEqual(meta, { title: '长安二月雨', author: '顾青山' });
  assert.deepEqual(blocks.map((b) => b.text), ['雨夜', '正文。']);
});

test('文件名兜底书名：去掉扩展名与下划线', () => {
  assert.equal(mdFallbackTitle('长安_二月雨.md'), '长安 二月雨');
  assert.equal(mdFallbackTitle('novel.markdown'), 'novel');
});

test('结构化块转纯文本：标题用 #，缩进用全角两格', () => {
  const text = blocksToText([
    { type: 'heading', text: '第一章 雨夜' },
    { type: 'para', text: '缩进段落', indent: true },
    { type: 'para', text: '普通段落', indent: false },
  ]);
  assert.equal(text, '# 第一章 雨夜\n\u3000\u3000缩进段落\n普通段落');
});

test('TXT 导入：保留原始换行与空行，书名取文件名', async () => {
  const file = new File(['第一行\n\n第三行\n'], '雨夜.txt', { type: 'text/plain' });
  const res = await importFile(file);
  assert.equal(res.source, 'txt');
  assert.equal(res.text, '第一行\n\n第三行\n');
  assert.deepEqual(res.meta, { title: '雨夜', author: '' });
  assert.equal(res.fileName, '雨夜.txt');
});

test('MD 导入：走解析并回填书名 / 作者', async () => {
  const src = ['---', 'title: 长安二月雨', 'author: 顾青山', '---', '# 第一章 雨夜', '正文。'].join('\n');
  const file = new File([src], 'fallback.md', { type: 'text/markdown' });
  const res = await importFile(file);
  assert.equal(res.source, 'md');
  assert.equal(res.text, '# 第一章 雨夜\n正文。');
  assert.deepEqual(res.meta, { title: '长安二月雨', author: '顾青山' });
});

test('旧版 .doc 与未知格式明确报错，不静默读成乱码', async () => {
  await assert.rejects(() => importFile(new File(['x'], '旧稿.doc')), /另存为 \.docx/);
  await assert.rejects(() => importFile(new File(['x'], '封面.pdf')), /仅支持 TXT/);
  await assert.rejects(() => importFile(new File(['  \n'], '空.txt')), /没有可排版的文字/);
});
