import { describe, expect, it } from 'vitest';
import { fbm, hash32, makeNoise3, makeRng, subSeed } from '../src/core/index';

describe('rng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = makeRng(42);
    const b = makeRng(42);
    for (let i = 0; i < 1000; i++) expect(a.int()).toBe(b.int());
  });

  it('gives different sequences for different seeds', () => {
    const a = (() => {
      const r = makeRng(1);
      return Array.from({ length: 8 }, () => r.int());
    })();
    const b = (() => {
      const r = makeRng(2);
      return Array.from({ length: 8 }, () => r.int());
    })();
    expect(a).not.toEqual(b);
  });

  it('keeps a known sequence (golden values guard against accidental changes)', () => {
    const r = makeRng(12345);
    expect([r.int(), r.int(), r.int()]).toMatchSnapshot();
    expect(hash32('planedaro')).toMatchSnapshot();
  });

  it('stays inside its ranges', () => {
    const r = makeRng(7);
    for (let i = 0; i < 10_000; i++) {
      const n = r.next();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
      const k = r.range(-3, 3);
      expect(k).toBeGreaterThanOrEqual(-3);
      expect(k).toBeLessThanOrEqual(3);
    }
  });

  it('covers both ends of an integer range', () => {
    const r = makeRng(9);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(r.range(1, 4));
    expect([...seen].sort((x, y) => x - y)).toEqual([1, 2, 3, 4]);
  });

  it('refuses to pick from an empty list', () => {
    expect(() => makeRng(1).pick([])).toThrow();
  });

  it('shuffles without losing items', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(
      makeRng(3)
        .shuffle(items)
        .sort((x, y) => x - y),
    ).toEqual(items);
  });

  it('separates sub-seeds by label', () => {
    expect(subSeed(1, 'rings')).not.toBe(subSeed(1, 'moons'));
    expect(subSeed(1, 'rings')).toBe(subSeed(1, 'rings'));
  });
});

describe('noise', () => {
  it('is deterministic and bounded', () => {
    const n1 = makeNoise3(5);
    const n2 = makeNoise3(5);
    for (let i = 0; i < 200; i++) {
      const p = [i * 0.37, i * 0.11, i * -0.23] as const;
      const v = n1(...p);
      expect(v).toBe(n2(...p));
      expect(Math.abs(v)).toBeLessThanOrEqual(1.0001);
      expect(Number.isFinite(fbm(n1, p[0], p[1], p[2]))).toBe(true);
    }
  });
});
