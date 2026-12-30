/**
 * The film containers (0.4). The files are read back here box by box; that real players take them is
 * checked in a browser (apps/workshop/e2e/studio.spec.ts).
 */
import { describe, expect, it } from 'vitest';
import { mp4File, type EncodedPicture } from '../src/view/video/mp4';
import { webmFile } from '../src/view/video/webm';

const info = { width: 1080, height: 1920, fps: 30 };
const films = (order: number[]): EncodedPicture[] =>
  order.map((shown, i) => ({ data: new Uint8Array(10 + i).fill(i + 1), key: i % 4 === 0, shown }));

interface Box {
  type: string;
  at: number;
  body: Uint8Array;
}
function boxes(b: Uint8Array, from = 0): Box[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: Box[] = [];
  for (let at = from; at < b.length;) {
    const size = dv.getUint32(at);
    expect(size).toBeGreaterThanOrEqual(8);
    expect(at + size).toBeLessThanOrEqual(b.length);
    out.push({
      type: String.fromCharCode(...b.subarray(at + 4, at + 8)),
      at,
      body: b.subarray(at + 8, at + size),
    });
    at += size;
  }
  return out;
}
const find = (b: Uint8Array, ...path: string[]): Uint8Array =>
  path.reduce((x, type) => boxes(x).find((y) => y.type === type)!.body, b);
const words = (b: Uint8Array) =>
  Array.from({ length: b.length >> 2 }, (_, i) => new DataView(b.buffer, b.byteOffset).getUint32(i * 4));

describe('mp4File', () => {
  const avcC = Uint8Array.of(1, 0x64, 0, 0x28, 0xff);

  it('has its index first, and the index points at the pictures', () => {
    const pics = films([0, 1, 2, 3, 4, 5]);
    const file = mp4File(pics, avcC, info);
    const top = boxes(file);
    expect(top.map((b) => b.type)).toEqual(['ftyp', 'moov', 'mdat']);
    const table = find(file, 'moov', 'trak', 'mdia', 'minf', 'stbl');
    const [, , offset] = words(find(table, 'stco'));
    expect(offset).toBe(top[2]!.at + 8);
    expect(words(find(table, 'stsz')).slice(2)).toEqual([6, ...pics.map((p) => p.data.length)]);
    expect(words(find(table, 'stss')).slice(1)).toEqual([2, 1, 5]);
    expect([...top[2]!.body]).toEqual(pics.flatMap((p) => [...p.data]));
    expect(boxes(table).some((b) => b.type === 'ctts')).toBe(false);
  });

  it('lasts as long as its pictures', () => {
    const [, , , scale, length] = words(find(mp4File(films([0, 1, 2]), avcC, info), 'moov', 'mvhd'));
    expect(length! / scale!).toBeCloseTo(0.1, 6);
  });

  it('keeps pictures that come in another order than they are shown', () => {
    const file = mp4File(films([0, 3, 1, 2]), avcC, info);
    const table = find(file, 'moov', 'trak', 'mdia', 'minf', 'stbl');
    // Shown − decoded is 0, 2, −1, −1; the earliest one shifts all by a picture (undone by the edit list).
    expect(words(find(table, 'ctts')).slice(1)).toEqual([3, 1, 512, 1, 3 * 512, 2, 0]);
    expect(words(find(file, 'moov', 'trak', 'edts', 'elst'))[3]).toBe(512);
  });
});

describe('webmFile', () => {
  const size = (b: Uint8Array, at: number) => b.subarray(at + 1, at + 8).reduce((n, x) => n * 256 + x, 0);

  it('is one known-size segment whose index points at each cluster', () => {
    const pics = films([0, 1, 2, 3, 4, 5]);
    const file = webmFile(pics, 'vp9', info);
    expect([...file.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    const segment = 12 + size(file, 4);
    expect([...file.subarray(segment, segment + 4)]).toEqual([0x18, 0x53, 0x80, 0x67]);
    const body = file.subarray(segment + 12);
    expect(size(file, segment + 4)).toBe(body.length);
    const clusters: number[] = [];
    const cues: number[] = [];
    for (let at = 0; at < body.length;) {
      const id = (body[at]! << 24) | (body[at + 1]! << 16) | (body[at + 2]! << 8) | body[at + 3]!;
      const n = size(body, at + 4);
      if (id === 0x1f43b675) clusters.push(at);
      if (id === 0x1c53bb6b)
        for (let i = at + 12; i < at + 12 + n; i++)
          if (body[i] === 0xf1 && body[i + 1] === 1 && body[i + 8] === 8) cues.push(size(body, i + 9));
      at += 12 + n;
    }
    expect(clusters).toHaveLength(2);
    expect(cues).toEqual(clusters);
  });
});
