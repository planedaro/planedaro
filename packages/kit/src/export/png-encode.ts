/**
 * A small, deterministic PNG encoder (RGB or RGBA, 8 bits). The same pixels always give the same
 * bytes, in Node and in every browser, because compression is done by fflate (pure JS) instead
 * of the browser's own encoder. Used for the textures inside GLB files.
 */
import { zlibSync } from 'fflate';
import { PNG_SIGNATURE, makeChunk } from '../core/png';

/** Paeth predictor (PNG filter 4). */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * Encodes pixels as PNG. `rgba` is width × height × 4 bytes, rows top to bottom. With
 * `alpha: false` the alpha channel is dropped (smaller files for opaque maps).
 */
export function encodePng(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  alpha = true,
): Uint8Array {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 32768 ||
    height > 32768
  )
    throw new RangeError(`planedaro: PNG size ${width} × ${height} is not allowed`);
  if (rgba.length !== width * height * 4)
    throw new RangeError(`planedaro: ${rgba.length} bytes do not make a ${width} × ${height} RGBA image`);
  const ch = alpha ? 4 : 3;
  const stride = width * ch;
  const raw = new Uint8Array((stride + 1) * height);
  const line = new Uint8Array(stride);
  const prev = new Uint8Array(stride);
  const cand = [
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
    new Uint8Array(stride),
  ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      const d = x * ch;
      line[d] = rgba[s] as number;
      line[d + 1] = rgba[s + 1] as number;
      line[d + 2] = rgba[s + 2] as number;
      if (alpha) line[d + 3] = rgba[s + 3] as number;
    }
    // Try the five filters and keep the one with the smallest sum of absolute values (the usual
    // heuristic from the PNG spec); ties keep the lower filter number, so the choice is stable.
    let best = 0;
    let bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      const out = cand[f] as Uint8Array;
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= ch ? (line[i - ch] as number) : 0;
        const b = prev[i] as number;
        const c = i >= ch ? (prev[i - ch] as number) : 0;
        const x = line[i] as number;
        const v =
          f === 0 ? x : f === 1 ? x - a : f === 2 ? x - b : f === 3 ? x - ((a + b) >> 1) : x - paeth(a, b, c);
        const byte = v & 255;
        out[i] = byte;
        sum += byte < 128 ? byte : 256 - byte;
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = f;
      }
    }
    raw[y * (stride + 1)] = best;
    raw.set(cand[best] as Uint8Array, y * (stride + 1) + 1);
    prev.set(line);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  const idat = zlibSync(raw, { level: 6 });
  const parts = [
    Uint8Array.from(PNG_SIGNATURE),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', new Uint8Array()),
  ];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const png = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    png.set(p, o);
    o += p.length;
  }
  return png;
}

/**
 * Halves an RGBA image (2 × 2 box filter) until both sides are at most `max`. An odd last row or
 * column is dropped at each step (the kit's maps are powers of two, so nothing is lost there).
 */
export function shrink(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  max: number,
): { data: Uint8Array; width: number; height: number } {
  let d = rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  let w = width;
  let h = height;
  while ((w > max || h > max) && w >= 2 && h >= 2) {
    const nw = w >> 1;
    const nh = h >> 1;
    const out = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++)
        for (let c = 0; c < 4; c++) {
          const i = (y * 2 * w + x * 2) * 4 + c;
          out[(y * nw + x) * 4 + c] =
            ((d[i] as number) +
              (d[i + 4] as number) +
              (d[i + w * 4] as number) +
              (d[i + w * 4 + 4] as number) +
              2) >>
            2;
        }
    d = out;
    w = nw;
    h = nh;
  }
  return { data: d, width: w, height: h };
}
