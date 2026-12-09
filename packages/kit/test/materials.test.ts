import { describe, expect, it } from 'vitest';
import { BODY_MATERIALS } from '../src/core/index';
import {
  fromOklab,
  lightness,
  mix,
  parseHex,
  painterIds,
  toHex,
  toOklab,
  tones,
} from '../src/materials/index';

describe('colour', () => {
  it('parses and prints hex', () => {
    expect(toHex(parseHex('#b5673a'))).toBe('#b5673a');
    expect(toHex(parseHex('#fff'))).toBe('#ffffff');
    expect(parseHex('nope')).toEqual([0.5, 0.5, 0.5]);
  });
  it('round-trips through OKLab', () => {
    for (const hex of ['#b5673a', '#2e4057', '#f2e8cf', '#000000', '#ffffff']) {
      expect(toHex(fromOklab(toOklab(parseHex(hex))))).toBe(hex);
    }
  });
  it('derives tones in the right order for any colour', () => {
    for (const hex of ['#b5673a', '#2244ff', '#e0e0e0', '#1a1a1a', '#6d8c3f', '#ff00aa']) {
      const t = tones(hex, '#c9a24e');
      expect(lightness(t.deep)).toBeLessThan(lightness(t.shade) + 1e-6);
      expect(lightness(t.shade)).toBeLessThanOrEqual(lightness(t.base) + 1e-6);
      expect(lightness(t.light)).toBeGreaterThanOrEqual(lightness(t.base) - 1e-6);
    }
  });
  it('mixes', () => {
    expect(toHex(mix(parseHex('#000000'), parseHex('#ffffff'), 0))).toBe('#000000');
    expect(toHex(mix(parseHex('#000000'), parseHex('#ffffff'), 1))).toBe('#ffffff');
  });
});

describe('painters', () => {
  it('has a painter for every catalogue material', () => {
    for (const id of BODY_MATERIALS) expect(painterIds()).toContain(id);
  });
});
