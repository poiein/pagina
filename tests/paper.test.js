// 底图预设回归（node --test）
// 预设只提供采样参数：六档纸面、纯白无贴图、贴图真实存在且同源、正文对比度达标。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BODY_FONTS, PAPERS, PAPER_DEFAULT, PAPER_IMG_RATIO, SPEC } from '../src/config.js';
import {
  pageInkVars,
  paperIds,
  paperImage,
  paperPreset,
  paperTileSize,
} from '../src/core/paper.js';
import { createCtx, measureSignature } from '../src/core/templates.js';

const DEFAULT = PAPERS.find((p) => p.id === PAPER_DEFAULT);
const PLAIN = PAPERS.find((p) => p.id === 'plain');
const PHOTO = PAPERS.filter((p) => p.img);

const luminance = (hex) => {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('六档底图：id 唯一、默认纸存在、纯白无贴图、实拍字段完整', () => {
  assert.equal(paperIds.length, PAPERS.length);
  assert.equal(PAPERS.length, 6);
  assert.equal(PHOTO.length, 5);
  assert.equal(new Set(paperIds).size, paperIds.length);
  assert.equal(paperIds.includes(PAPER_DEFAULT), true);
  assert.equal(DEFAULT.name, '白纤维纸');
  assert.equal(PAPERS[0].id, 'white', '默认纸材排在第一，chips 顺序与之一致');

  PAPERS.forEach((p) => {
    assert.ok(p.id && p.name && p.note, `${p.id} 缺少界面必需字段`);
    assert.ok(['light', 'dark'].includes(p.skin), `${p.id} skin 非法`);
    assert.match(p.top, /^#[0-9a-f]{6}$/i);
    assert.match(p.bottom, /^#[0-9a-f]{6}$/i);
    assert.ok(p.sheen >= 0 && p.sheen <= 0.6, `${p.id} 漫射光过强`);
    assert.ok(p.vignette >= 0 && p.vignette <= 0.12, `${p.id} 四角压暗过重`);
    for (const k of ['ink', 'inkSoft', 'inkFaint']) {
      assert.match(p[k], /^#[0-9a-f]{6}$/i, `${p.id}.${k} 必须是十六进制色`);
    }
    assert.match(p.line, /^rgba\(/, `${p.id}.line 必须是 rgba`);
    assert.match(p.rule, /^rgba\(/, `${p.id}.rule 必须是 rgba`);
    if (p.img) {
      assert.ok(p.thumb, `${p.id} 缺少缩略图`);
      assert.ok(p.scale >= 1 && p.scale <= 1.5, `${p.id} scale 越界（<1 会露出横向空白）`);
    }
  });

  assert.deepEqual([PLAIN.top, PLAIN.bottom], ['#ffffff', '#ffffff'], '纯白必须是纯白渐变');
  assert.equal(PLAIN.img, undefined, '纯白不许带贴图');
  assert.equal(PLAIN.thumb, undefined, '纯白不许带缩略图');
  assert.equal(PLAIN.sheen, 0, '纯白不许有漫射光');
  assert.equal(PLAIN.vignette, 0, '纯白不许有四角压暗');
});

test('贴图取自 papertexture：真实存在于 src/assets/paper，且不是 base64 内联', () => {
  for (const p of PHOTO) {
    for (const url of [p.img, p.thumb]) {
      assert.match(url, /^file:/, `${p.id} 贴图必须是本地资源 URL`);
      assert.doesNotMatch(url, /^data:/, `${p.id} 不许把整张图塞进配置`);
      const file = fileURLToPath(url);
      assert.match(file, /\/src\/assets\/paper\//, `${p.id} 贴图必须落在 assets/paper`);
      assert.ok(existsSync(file), `${p.id} 缺少贴图文件 ${file}`);
      assert.ok(statSync(file).size > 0, `${p.id} 贴图为空`);
    }
    assert.ok(statSync(fileURLToPath(p.thumb)).size < 60 * 1024, `${p.id} 缩略图过大`);
  }
});

test('正文墨色与纸面底色对比度 ≥ 4.5，次级文字 ≥ 3', () => {
  for (const p of PAPERS) {
    assert.ok(
      contrast(p.ink, p.bottom) >= 4.5,
      `${p.id} 正文对比度不足：${contrast(p.ink, p.bottom).toFixed(2)}`,
    );
    assert.ok(contrast(p.inkSoft, p.bottom) >= 3, `${p.id} 次级文字对比度不足`);
  }
});

test('深色布面用浅墨、浅色纸用深墨：skin 与墨色亮度一致', () => {
  for (const p of PAPERS) {
    assert.equal(luminance(p.ink) > luminance(p.bottom), p.skin === 'dark', `${p.id} 方向不一致`);
  }
});

test('未知 / 缺失底图回落默认纸面；纯白没有贴图地址', () => {
  assert.equal(paperPreset('nope'), DEFAULT);
  assert.equal(paperPreset(undefined), DEFAULT);
  assert.equal(paperPreset(PAPERS[1].id), PAPERS[1]);
  assert.equal(paperImage(PLAIN), null);
  PHOTO.forEach((p) => assert.equal(paperImage(p), p.img));
});

test('贴图平铺几何：宽 = 页宽 × scale，高按 3:4；纯白没有贴图尺寸', () => {
  const pageW = SPEC.baseWidth;
  for (const p of PHOTO) {
    const { w, h } = paperTileSize(p, pageW);
    assert.equal(w, Math.round(pageW * p.scale), p.id);
    assert.equal(h, Math.round(w / PAPER_IMG_RATIO), p.id);
    assert.ok(w >= pageW, `${p.id} 贴图窄于页面会露底`);
  }
  assert.equal(paperTileSize(PLAIN, pageW), null);
  assert.deepEqual(paperTileSize(DEFAULT, 1080), { w: 1350, h: 1800 });
});

test('底图只影响观感：不改变任何排版度量；换正文字体必须改变缓存签名', () => {
  const base = { pageWidth: SPEC.baseWidth, density: { v: 42 }, leading: { v: 1.92 } };
  const a = createCtx({ ...base, paper: DEFAULT });
  const b = createCtx({ ...base, paper: PLAIN });
  assert.equal(
    measureSignature(a, SPEC.baseWidth - a.padX * 2),
    measureSignature(b, SPEC.baseWidth - a.padX * 2),
  );

  const song = createCtx({ ...base, bodyFont: BODY_FONTS[0] });
  const ming = createCtx({ ...base, bodyFont: BODY_FONTS[1] });
  assert.equal(song.bodyFamily, BODY_FONTS[0].family);
  assert.equal(ming.bodyFamily, BODY_FONTS[1].family);
  assert.notEqual(measureSignature(song, 828), measureSignature(ming, 828));
});

test('页面墨色变量齐全，且不触碰页面配色以外的样式', () => {
  const vars = pageInkVars(DEFAULT);
  assert.deepEqual(Object.keys(vars).sort(), [
    '--paper-ink',
    '--paper-ink-faint',
    '--paper-ink-soft',
    '--paper-line',
    '--paper-rule',
  ]);
  for (const p of PAPERS) assert.equal(pageInkVars(p)['--paper-ink'], p.ink);
});
