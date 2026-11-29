// 中文行级换行回归（node --test）
// 口径：只在行边界断段、禁则、首行缩进、逐字符无损。
import test from 'node:test';
import assert from 'node:assert/strict';
import { breakLines, canBreak, isSpace } from '../src/core/line-break.js';
import { normalize } from '../src/core/doc-model.js';

const mono = { charAdv: () => 1 };

test('行宽按逐字步进计算：首行缩进让出的宽度只影响首行', () => {
  const lines = breakLines('一二三四五六七八九十', {
    width: 4,
    firstWidth: 2,
    ...mono,
  });
  assert.deepEqual(
    lines.map((l) => l.text),
    ['一二', '三四五六', '七八九十'],
  );
});

test('拉丁词不拆开：空格是合法断点，整词落到下一行', () => {
  const lines = breakLines('hello world', { width: 5, ...mono });
  assert.deepEqual(
    lines.map((l) => l.text),
    ['hello', 'world'],
  );
});

test('禁则：收尾标点不落到行首，开引号 / 开括号不留在行尾', () => {
  const closers = breakLines('他说。', { width: 2, ...mono });
  assert.equal(closers.length, 2);
  assert.doesNotMatch(closers[1].text[0], /[。，！？；：、）》」』〉”’…—·]/);

  const openers = breakLines('（一二三', { width: 2, ...mono });
  openers.forEach((l) => assert.doesNotMatch(l.text.at(-1), /[（【《「『〈“‘([{]/));

  assert.equal(canBreak('说', '。'), false);
  assert.equal(canBreak('（', '一'), false);
  assert.equal(canBreak('h', 'i'), false);
  assert.equal(canBreak('他', '说'), true);
});

test('空白不进行首行尾；段落文本经 normalize 后逐字无损', () => {
  const text = '  夜风穿过长街，灯影碎了一地。  他站着没动。  ';
  const lines = breakLines(text, { width: 6, firstWidth: 4, ...mono });
  lines.forEach((l) => {
    assert.equal(isSpace(l.text[0]), false);
    assert.equal(isSpace(l.text.at(-1)), false);
    assert.ok(l.text.length > 0);
  });
  assert.equal(
    normalize(lines.map((l) => l.text).join('')),
    normalize(text),
  );
});

test('行宽包含字距，换行结果与自然宽度一致', () => {
  const lines = breakLines('一二三四五六', {
    width: 5,
    charAdv: () => 2,
    tracking: 1,
  });
  // 每字 2 + 字距 1：宽度 5 只能放 2 字（2+1+2 = 5）
  assert.deepEqual(
    lines.map((l) => l.text.length),
    [2, 2, 2],
  );
  assert.ok(lines.every((l) => l.width <= 5.001));
});
