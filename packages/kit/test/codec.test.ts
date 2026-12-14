import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  CODE_PREFIX,
  compactJson,
  decodePlanet,
  defaultPlanet,
  encodePlanet,
  fromBase64Url,
  toBase64Url,
  validatePlanet,
} from '../src/core/index';
import { rich } from './fixtures';

const raw = (json: string) => CODE_PREFIX + toBase64Url(deflateRawSync(Buffer.from(json)));

describe('base64url', () => {
  it('round-trips every byte value', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
  });
  it('rejects characters outside the alphabet', () => {
    expect(fromBase64Url('ab+c')).toBeNull();
    expect(fromBase64Url('ab c')).toBeNull();
  });
});

describe('share codes', () => {
  it('round-trips the default planet into a tiny code', async () => {
    const d = defaultPlanet(9);
    const { code, linkSafe } = await encodePlanet(d);
    expect(code.startsWith('p2.')).toBe(true);
    expect(code.length).toBeLessThan(40);
    expect(linkSafe).toBe(true);
    expect((await decodePlanet(code))?.recipe).toEqual(d);
  });

  it('round-trips a rich planet exactly', async () => {
    const r = validatePlanet(rich).recipe;
    const { code } = await encodePlanet(r);
    const back = await decodePlanet(code);
    expect(back?.warnings).toEqual([]);
    expect(back?.recipe).toEqual(r);
  });

  it('writes defaults only once: compact JSON leaves them out', () => {
    expect(JSON.parse(compactJson(defaultPlanet(5)))).toEqual({ v: 2, seed: 5 });
  });

  it('accepts a leading # and surrounding spaces (pasted links)', async () => {
    const { code } = await encodePlanet(defaultPlanet(3));
    expect((await decodePlanet(`  #${code} `))?.recipe.seed).toBe(3);
  });

  it('returns null for things that are not planet codes', async () => {
    for (const x of [null, 12, '', 'p2.', 'p1.abc', 'hello', 'p2.!!!!', 'p2.' + 'A'.repeat(300_000)])
      expect(await decodePlanet(x)).toBeNull();
  });

  it('returns null for corrupted data', async () => {
    const { code } = await encodePlanet(validatePlanet(rich).recipe);
    const broken = code.slice(0, 3) + 'zz' + code.slice(10);
    expect(await decodePlanet(broken)).toBeNull();
  });

  it('stops a decompression bomb without unpacking it', async () => {
    const bomb = raw(`{"v":2,"name":"${' '.repeat(20_000_000)}"}`);
    expect(bomb.length).toBeLessThan(40_000);
    const t = performance.now();
    expect(await decodePlanet(bomb)).toBeNull();
    expect(performance.now() - t).toBeLessThan(2000);
  });

  it('validates whatever is inside a well-formed code', async () => {
    const res = await decodePlanet(
      raw(JSON.stringify({ v: 2, seed: 4, mix: { topic: 'casino' }, nodes: 'x' })),
    );
    expect(res?.recipe.mix.topic).toBe('tea-house');
    expect(res?.warnings.length).toBeGreaterThan(0);
  });

  it('returns null for valid compression of invalid JSON', async () => {
    expect(await decodePlanet(raw('{not json'))).toBeNull();
  });
});
