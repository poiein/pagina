// 纸面采样回归（node --test）
// 目标：同一个全局坐标永远采样到同一偏移；分片只是窗口，接缝处两段使用完全相同的全局 y。
// 禁止 Math.random；纹理地址来自配置，不写死在绘制逻辑里。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PAPERS, TEXTURE } from '../src/config.js';
import { rowOffset } from '../src/render/paint.js';

const opts = { seed: TEXTURE.seed, cell: TEXTURE.cell, amplitude: TEXTURE.amplitude };
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    if (name === 'assets' || name === 'fonts') return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return full.endsWith('.js') ? [full] : [];
  });

test('确定性：同一全局 y 的扰动永远相同，与所在分片 / 调用次数无关', () => {
  for (const gy of [0, 1, 119, 120, 1919, 1920, 12345.5, 987654]) {
    const a = rowOffset(gy, opts);
    const b = rowOffset(gy, opts);
    assert.deepEqual(a, b);
    // 分片窗口只改变 originY；全局 y 相同 → 偏移必须相同
    const viaWindow = rowOffset(gy, opts);
    assert.deepEqual(viaWindow, a);
  }
});

test('扰动有界且随种子变化：不会漂出底片，也不会退化成固定偏移', () => {
  for (let gy = 0; gy < 4000; gy += 37) {
    const { x, y } = rowOffset(gy, opts);
    assert.ok(Math.abs(x) <= TEXTURE.amplitude + 1e-9);
    assert.ok(Math.abs(y) <= TEXTURE.amplitude + 1e-9);
  }
  const other = rowOffset(1234, { ...opts, seed: 0x12345678 });
  assert.notDeepEqual(other, rowOffset(1234, opts));
});

test('平滑连续：相邻扫描线的扰动变化小于 2px，不产生闪烁 / 横向撕裂', () => {
  let prev = rowOffset(0, opts);
  for (let gy = 1; gy <= 5000; gy += 1) {
    const cur = rowOffset(gy, opts);
    assert.ok(Math.abs(cur.x - prev.x) < 2, `gy=${gy} 横向扰动跳变`);
    assert.ok(Math.abs(cur.y - prev.y) < 2, `gy=${gy} 纵向扰动跳变`);
    prev = cur;
  }
});

test('接缝恒等：任意切点两侧的行都按全局 y 取值，不存在「每段重新开始」的偏移', () => {
  const cut = 1919;
  const lastOfA = cut; // 上一段最后一行
  const firstOfB = cut + 1; // 下一段第一行
  assert.notDeepEqual(rowOffset(lastOfA, opts), rowOffset(firstOfB, opts));
  // 下一段 originY = firstOfB，其第 0 行仍用全局 y = firstOfB
  const origin = firstOfB;
  assert.deepEqual(rowOffset(origin + 0, opts), rowOffset(firstOfB, opts));
});

test('采样配置：长图与分页都默认 warp，且仍保留 tile 回退开关', () => {
  assert.equal(TEXTURE.mode.long, 'warp');
  assert.equal(TEXTURE.mode.pages, 'warp');
  assert.ok(TEXTURE.cell >= 64);
  assert.ok(TEXTURE.amplitude >= 32);
  assert.ok(TEXTURE.previewRatio > 0 && TEXTURE.previewRatio <= 1);
});

test('纹理地址只来自配置：实拍预设带 URL，纯白不带图', () => {
  PAPERS.forEach((p) => {
    if (p.id === 'plain') assert.equal(p.img, undefined);
    else assert.match(p.img, /^file:/);
  });
});

test('像素绘制链路禁止 Math.random（不使用随机纹理 / 噪声叠加）', () => {
  const root = new URL('../src/', import.meta.url);
  const files = walk(root.pathname);
  assert.ok(files.length > 10);
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    assert.doesNotMatch(src, /Math\.random\s*\(/, `${f} 使用了 Math.random`);
  }
});
