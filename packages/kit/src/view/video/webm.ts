/**
 * A WebM file from VP9 or VP8 pictures (0.4), for browsers that cannot make H.264. One video track
 * with an index of its key pictures, no dependency. Pure bytes in and out: no browser needed.
 */
import { joinBytes, type EncodedPicture, type FilmInfo } from './mp4';

type Part = Uint8Array | readonly number[];

/** An element's size as an 8-byte EBML number. */
function size8(n: number): number[] {
  const hi = Math.floor(n / 2 ** 32);
  return [
    1,
    (hi >>> 16) & 255,
    (hi >>> 8) & 255,
    hi & 255,
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
  ];
}

function idBytes(id: number): number[] {
  const out: number[] = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) out.unshift(v % 256);
  return out;
}

const element = (id: number, ...parts: Part[]): Uint8Array =>
  joinBytes([idBytes(id), size8(parts.reduce((n, p) => n + p.length, 0)), ...parts]);

/** A whole number, always 8 bytes, so an element keeps its size whatever the number is. */
const uint = (id: number, v: number) => element(id, [0, ...size8(v).slice(1)]);
const text = (id: number, s: string) =>
  element(
    id,
    Uint8Array.from(s, (c) => c.charCodeAt(0)),
  );
function float(id: number, v: number): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, v);
  return element(id, b);
}

/** The WebM file; `codec` is what the pictures are encoded with. */
export function webmFile(
  pictures: readonly EncodedPicture[],
  codec: 'vp9' | 'vp8',
  info: FilmInfo,
): Uint8Array {
  const ms = (shown: number) => Math.round((shown * 1000) / info.fps);
  const head = element(
    0x1a45dfa3,
    uint(0x4286, 1),
    uint(0x42f7, 1),
    uint(0x42f2, 4),
    uint(0x42f3, 8),
    text(0x4282, 'webm'),
    uint(0x4287, 4),
    uint(0x4285, 2),
  );
  const about = element(
    0x1549a966,
    uint(0x2ad7b1, 1_000_000),
    float(0x4489, ms(pictures.length)),
    text(0x4d80, 'Planedaro'),
    text(0x5741, 'Planedaro'),
  );
  const tracks = element(
    0x1654ae6b,
    element(
      0xae,
      uint(0xd7, 1),
      uint(0x73c5, 1),
      uint(0x83, 1),
      uint(0x9c, 0),
      text(0x86, codec === 'vp9' ? 'V_VP9' : 'V_VP8'),
      uint(0x23e383, Math.round(1e9 / info.fps)),
      element(0xe0, uint(0xb0, info.width), uint(0xba, info.height)),
    ),
  );
  // A cluster per key picture: a player can jump to each of them.
  const clusters: { time: number; bytes: Uint8Array }[] = [];
  for (let i = 0; i < pictures.length;) {
    let end = i + 1;
    while (end < pictures.length && !pictures[end]!.key) end++;
    const time = ms(pictures[i]!.shown);
    const blocks = pictures.slice(i, end).map((p) => {
      const at = ms(p.shown) - time;
      return element(0xa3, [0x81, (at >> 8) & 255, at & 255, p.key ? 0x80 : 0], p.data);
    });
    clusters.push({ time, bytes: element(0x1f43b675, uint(0xe7, time), ...blocks) });
    i = end;
  }
  const index = (first: number) => {
    let at = first;
    return element(
      0x1c53bb6b,
      ...clusters.map((c) => {
        const cue = element(0xbb, uint(0xb3, c.time), element(0xb7, uint(0xf7, 1), uint(0xf1, at)));
        at += c.bytes.length;
        return cue;
      }),
    );
  };
  const before = about.length + tracks.length;
  const cues = index(before + index(0).length);
  return joinBytes([head, element(0x18538067, about, tracks, cues, ...clusters.map((c) => c.bytes))]);
}
