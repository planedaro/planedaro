/**
 * K8: our own PNG encoder (used for GLB textures, so files are the same in Node and every
 * browser). Decoding with an independent inflate + PNG unfilter gives back the exact pixels.
 */
import { describe, expect, it } from 'vitest';
import { unzlibSync } from 'fflate';
import { encodePng, shrink } from '../src/export/png-encode';
import { pngChunks, makeRng } from '../src/core/index';

function decode(png: Uint8Array): { w: number; h: number; ch: number; px: Uint8Array } {
  const chunks = pngChunks(png)!;
  const ihdr = chunks[0]!.data;
  const dv = new DataView(ihdr.buffer, ihdr.byteOffset);
  const w = dv.getUint32(0);
  const h = dv.getUint32(4);
  expect(ihdr[8]).toBe(8); // bit depth
  const ch = ihdr[9] === 6 ? 4 : 3;
  const z = new Uint8Array(chunks.filter((c) => c.type === 'IDAT').reduce((n, c) => n + c.data.length, 0));
  let o = 0;
  for (const c of chunks) if (c.type === 'IDAT') z.set(c.data, (o += c.data.length) - c.data.length);
  const raw = unzlibSync(z);
  const stride = w * ch;
  const px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const a = x >= ch ? px[y * stride + x - ch]! : 0;
      const b = y > 0 ? px[(y - 1) * stride + x]! : 0;
      const c = x >= ch && y > 0 ? px[(y - 1) * stride + x - ch]! : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]!;
      px[y * stride + x] = (v + pred) & 255;
    }
  }
  return { w, h, ch, px };
}

describe('encodePng', () => {
  it('round-trips random and smooth images, with and without alpha', () => {
    const rng = makeRng(3);
    for (const [w, h] of [
      [1, 1],
      [7, 3],
      [64, 32],
      [33, 65],
    ] as const) {
      const rgba = new Uint8Array(w * h * 4);
      for (let i = 0; i < rgba.length; i++) rgba[i] = i % 3 === 0 ? rng.range(0, 255) : (i * 5) & 255;
      for (const alpha of [true, false]) {
        const d = decode(encodePng(rgba, w, h, alpha));
        expect([d.w, d.h, d.ch]).toEqual([w, h, alpha ? 4 : 3]);
        for (let i = 0, j = 0; i < rgba.length; i += 4, j += d.ch)
          for (let k = 0; k < d.ch; k++)
            if (d.px[j + k] !== rgba[i + k]) throw new Error(`pixel ${i / 4} differs`);
      }
    }
  });

  it('is deterministic and refuses bad sizes', () => {
    const rgba = new Uint8Array(16 * 16 * 4).map((_, i) => (i * 31) & 255);
    expect(encodePng(rgba, 16, 16)).toEqual(encodePng(rgba, 16, 16));
    expect(() => encodePng(rgba, 17, 16)).toThrow();
    expect(() => encodePng(rgba, 0, 16)).toThrow();
  });

  it('shrink halves by 2×2 averages until it fits', () => {
    const rgba = new Uint8Array(4 * 2 * 4);
    for (let i = 0; i < 8; i++) rgba.set([i * 10, 0, 0, 255], i * 4);
    const s = shrink(rgba, 4, 2, 2);
    expect([s.width, s.height]).toEqual([2, 1]);
    expect(Array.from(s.data.slice(0, 4))).toEqual([Math.round((0 + 10 + 40 + 50) / 4), 0, 0, 255]);
    const same = shrink(rgba, 4, 2, 8);
    expect(same.width).toBe(4);
  });
});
