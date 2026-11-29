// Pagina · 流式 PNG 拼接（只在 Worker 内运行）
//
// 长图超过 Canvas 单张上限时，逐段渲染再把像素压缩进同一个 zlib 流，
// 最后按 PNG 规范拼出整图；全程不创建超高画布，也不会重新排版。
// 每行用 Up 滤波（首行 None），压缩率接近常规 PNG 编码器；纸面与文字都不透明，
// 因此输出 RGB（color type 2），比 RGBA 少 25% 数据量。
import { STITCH } from '../config.js';

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const CHANNELS = 3;
const IDAT = Uint8Array.of(0x49, 0x44, 0x41, 0x54); // 'IDAT'

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1) >>> 0;
    table[n] = c >>> 0;
  }
  return table;
})();

function crcBytes(crc, bytes) {
  let c = crc >>> 0;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)) >>> 0;
  }
  return c;
}

const crc = (...parts) => {
  let c = 0xffffffff;
  parts.forEach((p) => {
    c = crcBytes(c, p);
  });
  return (c ^ 0xffffffff) >>> 0;
};

const u32 = (n) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
};

function chunk(type, data) {
  const typeBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i += 1) typeBytes[i] = type.charCodeAt(i);
  const head = new Uint8Array(8);
  new DataView(head.buffer).setUint32(0, data.length);
  head.set(typeBytes, 4);
  const out = new Uint8Array(8 + data.length + 4);
  out.set(head, 0);
  out.set(data, 8);
  out.set(u32(crc(typeBytes, data)), 8 + data.length);
  return out;
}

export class PngStitcher {
  constructor({ width, totalH }) {
    this.width = width;
    this.totalH = totalH;
    this.rowBytes = 1 + width * CHANNELS;
    this.rows = 0;
    this.prev = null;
    this.scratch = null;
    this.block = new Uint8Array(this.rowBytes * STITCH.blockRows);
    this.blockLen = 0;
    this.writer = null;
    this.compressed = null;
  }

  async open() {
    if (typeof CompressionStream === 'undefined') {
      throw new Error('当前环境不支持 CompressionStream，无法流式拼接 PNG');
    }
    const stream = new CompressionStream('deflate'); // zlib 封装，正是 PNG IDAT 需要的格式
    this.writer = stream.writable.getWriter();
    this.compressed = (async () => {
      const reader = stream.readable.getReader();
      const parts = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
      }
      return parts;
    })();
    this.compressed.catch(() => {});
  }

  async flushBlock() {
    if (!this.blockLen) return;
    const view = this.block.subarray(0, this.blockLen);
    this.blockLen = 0;
    await this.writer.write(view);
  }

  /** 把一段渲染好的画布按扫描线写进压缩流。画布必须是最终输出像素尺寸。 */
  async addStrip(canvas) {
    if (this.width !== canvas.width) {
      throw new Error(`长图拼接宽度不一致：${canvas.width} ≠ ${this.width}`);
    }
    const ctx = canvas.getContext('2d');
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const src = image.data;
    const stride = canvas.width * 4;
    const width = this.width;
    if (!this.prev) {
      this.prev = new Uint8Array(width * CHANNELS);
      this.scratch = new Uint8Array(width * CHANNELS);
    }

    const block = this.block;
    for (let y = 0; y < canvas.height; y += 1) {
      const start = this.blockLen;
      const up = this.rows > 0;
      block[start] = up ? 2 : 0; // PNG filter：Up / None
      const cur = this.scratch;
      const prev = this.prev;
      const rowBase = y * stride;
      for (let x = 0, si = rowBase, di = start + 1, pi = 0; x < width; x += 1, si += 4, di += 3, pi += 3) {
        const r = src[si];
        const g = src[si + 1];
        const b = src[si + 2];
        cur[pi] = r;
        cur[pi + 1] = g;
        cur[pi + 2] = b;
        if (up) {
          block[di] = (r - prev[pi]) & 0xff;
          block[di + 1] = (g - prev[pi + 1]) & 0xff;
          block[di + 2] = (b - prev[pi + 2]) & 0xff;
        } else {
          block[di] = r;
          block[di + 1] = g;
          block[di + 2] = b;
        }
      }
      // 交换缓冲：cur 成为下一行的 prev，旧 prev 复用作下一行的 scratch
      this.prev = cur;
      this.scratch = prev;
      this.rows += 1;
      this.blockLen += this.rowBytes;

      if (this.rows > this.totalH) throw new Error(`长图拼接高度超出预期：${this.rows} > ${this.totalH}`);
      if (this.blockLen + this.rowBytes > this.block.length) await this.flushBlock();
    }
  }

  async close() {
    if (this.rows !== this.totalH) {
      throw new Error(`长图拼接高度异常：${this.rows} ≠ ${this.totalH}`);
    }
    await this.flushBlock();
    await this.writer.close();
    const parts = await this.compressed;

    const ihdr = new Uint8Array(13);
    const view = new DataView(ihdr.buffer);
    view.setUint32(0, this.width);
    view.setUint32(4, this.totalH);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    ihdr[10] = 0; // deflate
    ihdr[11] = 0; // filter method
    ihdr[12] = 0; // no interlace

    const idat = [];
    parts.forEach((part) => {
      const head = new Uint8Array(8);
      new DataView(head.buffer).setUint32(0, part.length);
      head.set(IDAT, 4);
      idat.push(head, part, u32(crc(IDAT, part)));
    });

    return new Blob([SIGNATURE, chunk('IHDR', ihdr), ...idat, chunk('IEND', new Uint8Array(0))], {
      type: 'image/png',
    });
  }

  async abort() {
    try {
      await this.writer?.abort();
    } catch {
      // 会话已关闭，无需处理
    }
  }
}
