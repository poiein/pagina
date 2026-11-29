// 流式 PNG 拼接回归（node --test）
// 目标：分条带编码出的整图是合法 PNG，扫描线顺序 / Up 滤波跨条带连续，尺寸与条带累计一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import { PngStitcher } from '../src/render/stitch.js';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1) >>> 0;
    t[n] = c >>> 0;
  }
  return t;
})();

const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = (CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)) >>> 0;
  return (c ^ 0xffffffff) >>> 0;
};

const be32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  parts.forEach((p) => {
    out.set(p, off);
    off += p.length;
  });
  return out;
};

/** 假画布：按行传入 RGB 像素，返回 getImageData 所需的 RGBA。 */
const fakeCanvas = (rows) => {
  const width = rows[0].length;
  const data = new Uint8ClampedArray(rows.length * width * 4);
  rows.forEach((row, y) =>
    row.forEach(([r, g, b], x) => {
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }),
  );
  return {
    width,
    height: rows.length,
    getContext: () => ({ getImageData: () => ({ data }) }),
  };
};

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

test('跨条带编码为合法 PNG：IHDR、分块 CRC、扫描线顺序与 Up 滤波都正确', async () => {
  const a = [
    [
      [10, 20, 30],
      [40, 50, 60],
    ],
    [
      [10, 20, 30],
      [40, 50, 60],
    ],
  ];
  const b = [
    [
      [12, 22, 34],
      [39, 51, 61],
    ],
  ];
  const stitcher = new PngStitcher({ width: 2, totalH: 3 });
  await stitcher.open();
  await stitcher.addStrip(fakeCanvas(a));
  await stitcher.addStrip(fakeCanvas(b));
  const blob = await stitcher.close();
  const buf = new Uint8Array(await blob.arrayBuffer());

  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...buf.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const chunks = [];
  for (let off = 8; off < buf.length; ) {
    const len = be32(buf, off);
    const type = String.fromCharCode(...buf.subarray(off + 4, off + 8));
    const data = buf.subarray(off + 8, off + 8 + len);
    assert.equal(be32(buf, off + 8 + len), crc32(buf.subarray(off + 4, off + 8 + len)), `${type} CRC`);
    chunks.push({ type, data: Uint8Array.from(data) });
    off += len + 12;
  }
  assert.equal(chunks[0].type, 'IHDR');
  assert.equal(chunks.at(-1).type, 'IEND');
  assert.ok(chunks.slice(1, -1).every((c) => c.type === 'IDAT'));

  const ihdr = chunks[0].data;
  assert.equal(be32(ihdr, 0), 2);
  assert.equal(be32(ihdr, 4), 3);
  assert.equal(ihdr[8], 8);
  assert.equal(ihdr[9], 2);

  const raw = await inflate(concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  assert.deepEqual(
    [...raw],
    [
      0, 10, 20, 30, 40, 50, 60, // 首行 None
      2, 0, 0, 0, 0, 0, 0, // 与上行相同 → Up 差值全 0
      2, 2, 2, 4, 255, 1, 1, // 跨条带仍相对上一行做 Up 滤波
    ],
  );
});

test('尺寸守卫：宽度不一致或高度累计不符时拒绝出图', async () => {
  const stitcher = new PngStitcher({ width: 2, totalH: 2 });
  await stitcher.open();
  await assert.rejects(() => stitcher.addStrip(fakeCanvas([[[1, 2, 3]]])), /宽度不一致/);
  await stitcher.addStrip(
    fakeCanvas([
      [
        [1, 2, 3],
        [4, 5, 6],
      ],
    ]),
  );
  await assert.rejects(() => stitcher.close(), /高度异常/);
  await stitcher.abort();
});
