// 长图拼接切片回归（node --test）
// 手机端按 2× / 3× 导出时必须继续切块，保证每张小画布都在设备上限内。
import test from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS_LIMITS, MODES } from '../src/config.js';
import { maxSliceCssHeight } from '../src/export/raster.js';

test('拼接切片：任意倍率下宽度与单块面积都不越过画布上限', () => {
  const width = MODES.long.w;
  for (const ratio of [1, 2, 3]) {
    const slice = maxSliceCssHeight(width, ratio);
    assert.ok(slice >= 1, `倍率 ${ratio} 应有可用切片高度`);
    assert.ok(Math.round(width * ratio) <= CANVAS_LIMITS.maxSide);
    assert.ok(Math.round(slice * ratio) <= CANVAS_LIMITS.maxSide);
    assert.ok(width * slice * ratio * ratio <= CANVAS_LIMITS.maxArea);
  }
});

test('拼接切片：高倍率会把条带切得更短', () => {
  const width = MODES.long.w;
  assert.ok(maxSliceCssHeight(width, 3) < maxSliceCssHeight(width, 2));
  assert.ok(maxSliceCssHeight(width, 2) < maxSliceCssHeight(width, 1));
});
