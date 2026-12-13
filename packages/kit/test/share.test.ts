/**
 * K8: birth, name suggestions, PNG chunks and readPlanet (every way a planet comes back:
 * share code, link, .planet.json, PNG with the code inside, GLB with the code inside).
 * Hostile input never throws and never yields a planet that is not one.
 */
import { describe, expect, it } from 'vitest';
import {
  CODE_PREFIX,
  MAX_FILE,
  NAME_BLOCKLIST,
  PNG_KEY,
  PNG_SIGNATURE,
  birth,
  crc32,
  encodePlanet,
  isPng,
  localStamp,
  makeChunk,
  makeRng,
  planetFileNames,
  planetSlug,
  pngChunks,
  pngWithText,
  readGlbCode,
  readPlanet,
  readPngText,
  suggestName,
  toPlanetJson,
  validatePlanet,
  type PlanetRecipe,
} from '../src/core/index';
import { encodePng } from '../src/export/png-encode';
import golden from '../../../fixtures/golden-planets.json';

const planets = golden.planets as unknown as PlanetRecipe[];
const canon = (r: PlanetRecipe) => JSON.stringify(validatePlanet(r).recipe);

/** A tiny valid PNG made by our own encoder. */
function smallPng(): Uint8Array {
  const px = new Uint8Array(4 * 4 * 4).map((_, i) => (i * 37) & 255);
  return encodePng(px, 4, 4, true);
}

describe('birth', () => {
  it('stamps local time once and never re-births', () => {
    const r = { ...planets[0]!, born: null } as PlanetRecipe;
    const d = new Date(2026, 0, 2, 3, 4, 59);
    expect(localStamp(d)).toBe('2026-01-02T03:04');
    const b = birth(r, d);
    expect(b.born).toBe('2026-01-02T03:04');
    expect(r.born).toBeNull(); // input untouched
    expect(birth(b, new Date(2030, 5, 6))).toBe(b);
    // A born planet passes the validator with its time.
    expect(validatePlanet(b).recipe.born).toBe('2026-01-02T03:04');
  });
});

describe('suggestName', () => {
  it('is deterministic, pronounceable, clean and varied over 20,000 seeds', () => {
    const seen = new Set<string>();
    const rng = makeRng(99);
    for (let i = 0; i < 20_000; i++) {
      const seed = rng.int();
      const name = suggestName(seed);
      expect(suggestName(seed)).toBe(name);
      expect(name.length, name).toBeGreaterThanOrEqual(4);
      expect(name.length, name).toBeLessThanOrEqual(14);
      const word = name.split(/[ -]/)[0]!.toLowerCase();
      expect(word, name).toMatch(/^[a-z]+$/);
      expect(/[aeiou]{3}/.test(word), name).toBe(false);
      for (const bad of NAME_BLOCKLIST) expect(word.includes(bad), `${name} contains ${bad}`).toBe(false);
      expect(name).not.toBe('Planeda'); // the fallback is never needed
      seen.add(name);
    }
    expect(seen.size).toBeGreaterThan(18_000);
  });
});

describe('PNG chunks', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789')) >>> 0).toBe(0xcbf43926);
  });

  it('adds, replaces and reads the share code text chunk', () => {
    const png = smallPng();
    expect(isPng(png)).toBe(true);
    expect(readPngText(png)).toBeNull();
    const a = pngWithText(png, 'p2.first')!;
    expect(readPngText(a)).toBe('p2.first');
    const b = pngWithText(a, 'p2.second')!;
    expect(readPngText(b)).toBe('p2.second');
    // Replaced, not added twice; the text sits before the image data.
    const chunks = pngChunks(b)!;
    expect(chunks.filter((c) => c.type === 'tEXt')).toHaveLength(1);
    expect(chunks.findIndex((c) => c.type === 'tEXt')).toBeLessThan(
      chunks.findIndex((c) => c.type === 'IDAT'),
    );
    expect(chunks[0]!.type).toBe('IHDR');
    expect(chunks.at(-1)!.type).toBe('IEND');
    // Other keys are left alone.
    const c = pngWithText(b, 'hello', 'Comment')!;
    expect(readPngText(c)).toBe('p2.second');
    expect(readPngText(c, 'Comment')).toBe('hello');
  });

  it('refuses broken PNGs and text it cannot store', () => {
    const png = pngWithText(smallPng(), 'p2.x')!;
    const bad = png.slice();
    bad[bad.length - 20] = bad[bad.length - 20]! ^ 0xff; // flips a byte inside a chunk: its CRC no longer matches
    expect(pngChunks(bad)).toBeNull();
    expect(readPngText(bad)).toBeNull();
    expect(pngWithText(png, 'ğ')).toBeNull(); // tEXt is Latin-1 only
    expect(pngWithText(png, 'x', '')).toBeNull();
    expect(pngWithText(png.slice(0, 30), 'x')).toBeNull();
    expect(isPng(new Uint8Array(PNG_SIGNATURE))).toBe(true);
    expect(pngChunks(new Uint8Array(PNG_SIGNATURE))).toBeNull(); // no IHDR
    // A chunk written by hand is read back.
    expect(makeChunk('tEXt', new Uint8Array([97, 0, 98])).length).toBe(12 + 3);
  });
});

describe('readPlanet', () => {
  it('opens a planet from a code, a link, JSON text, .planet.json bytes, a PNG and a GLB', async () => {
    for (const r of planets.slice(0, 4)) {
      const want = canon(r);
      const { code } = await encodePlanet(r);
      const json = toPlanetJson(r);
      const png = pngWithText(smallPng(), code, PNG_KEY)!;
      const glb = fakeGlb({ asset: { version: '2.0', extras: { planedaro: code } } });
      const cases: [unknown, string][] = [
        [code, 'code'],
        [`#${code}`, 'code'],
        [`https://example.org/p/#${code}`, 'link'],
        [json, 'json'],
        [new TextEncoder().encode(json), 'json'],
        [png, 'png'],
        [new Blob([png as BlobPart]), 'png'],
        [glb, 'glb'],
        [glb.buffer, 'glb'],
      ];
      for (const [input, source] of cases) {
        const back = await readPlanet(input as string);
        expect(back?.source, source).toBe(source);
        expect(JSON.stringify(back?.recipe), source).toBe(want);
      }
      expect(readGlbCode(glb)).toBe(code);
    }
  });

  it('returns null, never throws, for anything else', async () => {
    const rng = makeRng(7);
    const junk: unknown[] = [
      '',
      '   ',
      'hello',
      CODE_PREFIX,
      `${CODE_PREFIX}!!!!`,
      '{"kind":"galaxy"}',
      '{"kind":"planet"', // cut JSON
      '[1,2,3]',
      'x'.repeat(300_000),
      smallPng(), // a PNG without a code
      pngWithText(smallPng(), 'not a code')!,
      fakeGlb({ asset: { version: '2.0' } }),
      fakeGlb({ asset: { version: '2.0', extras: { planedaro: 42 } } }),
      new Uint8Array(0),
      new Uint8Array([0xff, 0xfe, 0xfd]),
      new ArrayBuffer(16),
      null,
      undefined,
      42,
      {},
    ];
    for (let i = 0; i < 400; i++)
      junk.push(Uint8Array.from({ length: rng.range(0, 600) }, () => rng.range(0, 255)));
    for (const j of junk) await expect(readPlanet(j as string)).resolves.toBeNull();
    // Too big to even look at.
    const huge = { size: MAX_FILE + 1, arrayBuffer: () => Promise.reject(new Error('read')) };
    Object.setPrototypeOf(huge, Blob.prototype);
    await expect(readPlanet(huge as unknown as Blob)).resolves.toBeNull();
  });

  it('a GLB with a broken header or chunk lengths is refused', () => {
    const glb = fakeGlb({ asset: { version: '2.0', extras: { planedaro: 'p2.x' } } });
    for (const at of [0, 4, 8, 12, 16]) {
      const bad = glb.slice();
      new DataView(bad.buffer).setUint32(at, 0xffffffff, true);
      expect(readGlbCode(bad), `byte ${at}`).toBeNull();
    }
  });
});

describe('file names', () => {
  it('slugs Turkish names and keeps them safe', () => {
    expect(planetSlug('Çığ Ölçer Şehri')).toBe('cig-olcer-sehri');
    expect(planetSlug('İstanbul  !! 7')).toBe('istanbul-7');
    expect(planetSlug('../../etc/passwd')).toBe('etc-passwd');
    expect(planetSlug('')).toBe('planet');
    expect(planetSlug('🪐🪐')).toBe('planet');
    expect(planetSlug('a'.repeat(200)).length).toBeLessThanOrEqual(60);
    const n = planetFileNames({ ...planets[0]!, name: 'Buhar Dairesi' });
    expect(n).toEqual({
      json: 'buhar-dairesi.planet.json',
      png: 'buhar-dairesi.png',
      card: 'buhar-dairesi-card.png',
      svg: 'buhar-dairesi-card.svg',
      glb: 'buhar-dairesi.glb',
    });
  });
});

/** A minimal GLB: header + JSON chunk (enough for readGlbCode). */
function fakeGlb(json: unknown): Uint8Array {
  let text = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (text.length % 4)) % 4;
  if (pad) {
    const t = new Uint8Array(text.length + pad).fill(0x20);
    t.set(text);
    text = t;
  }
  const out = new Uint8Array(12 + 8 + text.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, text.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  return out;
}
