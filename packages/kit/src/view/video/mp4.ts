/**
 * An MP4 file from H.264 pictures (0.4): the smallest container a phone, a browser and a social
 * site all play. One video track, the index before the pictures (so a player can start at once),
 * no dependency. Pure bytes in and out: no browser needed.
 */

/** One encoded picture, in the order the decoder takes them. */
export interface EncodedPicture {
  data: Uint8Array;
  /** A picture a player can start from. */
  key: boolean;
  /** When it is shown: the number of the picture in the film, from 0. */
  shown: number;
}

/** What a container needs to know about a film. */
export interface FilmInfo {
  width: number;
  height: number;
  /** Pictures per second (a whole number). */
  fps: number;
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u16 = (...v: number[]) => v.flatMap((x) => [(x >>> 8) & 255, x & 255]);
const u32 = (...v: number[]) =>
  v.flatMap((x) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]);

/** Joins byte pieces into one array. */
export function joinBytes(parts: readonly (Uint8Array | readonly number[])[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function box(type: string, ...parts: (Uint8Array | readonly number[])[]): Uint8Array {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0);
  return joinBytes([u32(size), ascii(type), ...parts]);
}

/** Ticks of one picture; the track's time scale is this times the frame rate. */
const TICKS = 512;
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** Equal neighbours as [count, value] pairs, the way MP4 tables keep them. */
function runs(values: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && last[1] === v) last[0]++;
    else out.push([1, v]);
  }
  return out;
}

/**
 * The MP4 file. `avcC` is the decoder configuration the encoder gave (`decoderConfig.description`);
 * the pictures are in the matching length-prefixed form (`avc: { format: 'avc' }`).
 */
export function mp4File(pictures: readonly EncodedPicture[], avcC: Uint8Array, info: FilmInfo): Uint8Array {
  const { width, height, fps } = info;
  const scale = fps * TICKS;
  const length = pictures.length * TICKS;
  // An encoder may send pictures in another order than they are shown: then each gets its delay.
  const delays = pictures.map((p, i) => p.shown - i);
  const early = Math.max(0, ...delays.map((d) => -d));
  const reordered = delays.some((d) => d !== 0);
  const entry = box(
    'avc1',
    [0, 0, 0, 0, 0, 0, ...u16(1), ...u16(0, 0), ...u32(0, 0, 0), ...u16(width, height)],
    [...u32(0x480000, 0x480000, 0), ...u16(1)],
    new Uint8Array(32),
    [...u16(24), 0xff, 0xff],
    box('avcC', avcC),
    // No colour box: the pictures name their colours themselves, and browsers differ in them.
  );
  const keys = pictures.flatMap((p, i) => (p.key ? [i + 1] : []));
  const table = (offset: number) =>
    box(
      'stbl',
      box('stsd', u32(0, 1), entry),
      box('stts', u32(0, 1, pictures.length, TICKS)),
      box('stss', u32(0, keys.length, ...keys)),
      ...(reordered
        ? [
            box(
              'ctts',
              u32(0, runs(delays).length),
              ...runs(delays).map(([n, d]) => u32(n, (d + early) * TICKS)),
            ),
          ]
        : []),
      box('stsc', u32(0, 1, 1, pictures.length, 1)),
      box('stsz', u32(0, 0, pictures.length), ...pictures.map((p) => u32(p.data.length))),
      box('stco', u32(0, 1, offset)),
    );
  const movie = (offset: number) =>
    box(
      'moov',
      box(
        'mvhd',
        u32(0, 0, 0, scale, length, 0x10000),
        u16(0x100, 0),
        u32(0, 0),
        MATRIX,
        new Uint8Array(24),
        u32(2),
      ),
      box(
        'trak',
        box(
          'tkhd',
          u32(3, 0, 0, 1, 0, length, 0, 0),
          u16(0, 0, 0, 0),
          MATRIX,
          u32(width * 65536, height * 65536),
        ),
        ...(early ? [box('edts', box('elst', u32(0, 1, length, early * TICKS), u16(1, 0)))] : []),
        box(
          'mdia',
          box('mdhd', u32(0, 0, 0, scale, length), u16(0x55c4, 0)),
          box('hdlr', u32(0, 0), ascii('vide'), u32(0, 0, 0), ascii('Planedaro\0')),
          box(
            'minf',
            box('vmhd', u32(1, 0, 0)),
            box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
            table(offset),
          ),
        ),
      ),
    );
  const head = box('ftyp', ascii('isom'), u32(0x200), ascii('isomiso2avc1mp41'));
  // The index holds the place of the pictures, and its own size does not depend on that number.
  const start = head.length + movie(0).length + 8;
  const size = pictures.reduce((n, p) => n + p.data.length, 8);
  return joinBytes([head, movie(start), u32(size), ascii('mdat'), ...pictures.map((p) => p.data)]);
}
