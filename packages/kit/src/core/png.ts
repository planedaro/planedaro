/**
 * Small PNG chunk reader and writer: puts a planet's share code into a PNG file (and reads it
 * back) without touching the picture.
 *
 * A PNG file is an 8-byte signature followed by chunks: length (4 bytes, big-endian), type
 * (4 ASCII letters), data, and a CRC-32 of type + data. A `tEXt` chunk holds "keyword\0text" in
 * Latin-1 and is ignored by every image viewer, so it can carry the recipe. We insert ours
 * right before the first `IDAT` (image data) chunk.
 *
 * Input is untrusted (a file someone dropped): sizes are checked before every read and a bad
 * file gives `null`, never an exception.
 */

export const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const;
/** Keyword of our tEXt chunk. */
export const PNG_KEY = 'planedaro';
/** Longest text we write or accept in a tEXt chunk. */
export const PNG_TEXT_MAX = 256 * 1024;
const MAX_CHUNKS = 10_000;

let table: Uint32Array | null = null;
/** CRC-32 (the zlib/PNG polynomial). */
export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = (table[(c ^ (bytes[i] as number)) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** True when the bytes start with the PNG signature. */
export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

/** One chunk of a PNG file: its type and where its data sits. */
export interface PngChunk {
  type: string;
  /** Offset of the chunk (its length field) in the file. */
  offset: number;
  /** Data bytes (a view into the file). */
  data: Uint8Array;
}

const u32 = (b: Uint8Array, o: number) =>
  (((b[o] as number) << 24) |
    ((b[o + 1] as number) << 16) |
    ((b[o + 2] as number) << 8) |
    (b[o + 3] as number)) >>>
  0;

/** Lists the chunks of a PNG, or null if the file is not a well-formed PNG (bad CRC included). */
export function pngChunks(bytes: Uint8Array): PngChunk[] | null {
  if (!isPng(bytes)) return null;
  const out: PngChunk[] = [];
  let o = 8;
  while (o < bytes.length) {
    if (o + 12 > bytes.length || out.length >= MAX_CHUNKS) return null;
    const len = u32(bytes, o);
    if (len > bytes.length - o - 12) return null;
    const type = String.fromCharCode(...bytes.subarray(o + 4, o + 8));
    if (!/^[A-Za-z]{4}$/.test(type)) return null;
    if (crc32(bytes, o + 4, o + 8 + len) !== u32(bytes, o + 8 + len)) return null;
    out.push({ type, offset: o, data: bytes.subarray(o + 8, o + 8 + len) });
    o += 12 + len;
    if (type === 'IEND') break;
  }
  return out.length && out[0]?.type === 'IHDR' && out[out.length - 1]?.type === 'IEND' ? out : null;
}

function latin1(text: string): Uint8Array | null {
  const b = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 255) return null;
    b[i] = c;
  }
  return b;
}

/** One complete chunk (length, type, data, CRC). */
export function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

/**
 * Returns a copy of the PNG with a `tEXt` chunk `key` = `text` (an older one with the same key
 * is replaced). `text` must be Latin-1 (share codes are plain ASCII). Null if the input is not
 * a PNG or the text does not fit.
 */
export function pngWithText(bytes: Uint8Array, text: string, key: string = PNG_KEY): Uint8Array | null {
  const chunks = pngChunks(bytes);
  const k = latin1(key);
  const t = latin1(text);
  if (!chunks || !k || !t || k.length < 1 || k.length > 79 || t.length > PNG_TEXT_MAX) return null;
  const data = new Uint8Array(k.length + 1 + t.length);
  data.set(k, 0);
  data.set(t, k.length + 1);
  const ours = makeChunk('tEXt', data);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let placed = false;
  for (const c of chunks) {
    if (c.type === 'tEXt' && readText(c.data)?.key === key) continue;
    if (!placed && c.type === 'IDAT') {
      parts.push(ours);
      placed = true;
    }
    parts.push(bytes.subarray(c.offset, c.offset + 12 + c.data.length));
  }
  if (!placed) return null;
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function readText(data: Uint8Array): { key: string; text: string } | null {
  const zero = data.indexOf(0);
  if (zero < 1 || zero > 79) return null;
  let key = '';
  for (let i = 0; i < zero; i++) key += String.fromCharCode(data[i] as number);
  if (data.length - zero - 1 > PNG_TEXT_MAX) return null;
  let text = '';
  for (let i = zero + 1; i < data.length; i += 0x8000)
    text += String.fromCharCode(...data.subarray(i, Math.min(data.length, i + 0x8000)));
  return { key, text };
}

/** The text of the `tEXt` chunk named `key`, or null (not a PNG, no such chunk, broken file). */
export function readPngText(bytes: Uint8Array, key: string = PNG_KEY): string | null {
  const chunks = pngChunks(bytes);
  if (!chunks) return null;
  for (const c of chunks) {
    if (c.type !== 'tEXt') continue;
    const t = readText(c.data);
    if (t?.key === key) return t.text;
  }
  return null;
}
