import { describe, expect, it } from 'vitest';
import { dacos, dasin, datan, datan2, dcos, dhypot, dsin, makeRng } from '../src/core/index';
import { fingerprint, livingFingerprint } from '../src/mixer/index';

// The deterministic versions must agree with the engine's Math to within a few ulp: they exist
// to give the same bits on every engine, not different answers.
const close = (a: number, b: number) => Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(1, Math.abs(b));

describe('deterministic maths', () => {
  it('matches Math.sin and Math.cos over the range the kit uses', () => {
    const rng = makeRng(1);
    for (let i = 0; i < 100_000; i++) {
      const x = rng.float(-50, 50);
      expect(close(dsin(x), Math.sin(x)), `sin ${x}`).toBe(true);
      expect(close(dcos(x), Math.cos(x)), `cos ${x}`).toBe(true);
    }
    for (const x of [0, Math.PI / 2, Math.PI, -Math.PI, 2 * Math.PI, 1e-300, -0.7853981633974483]) {
      expect(close(dsin(x), Math.sin(x)), `sin ${x}`).toBe(true);
      expect(close(dcos(x), Math.cos(x)), `cos ${x}`).toBe(true);
    }
  });

  it('matches Math.atan, atan2, asin, acos and hypot', () => {
    const rng = makeRng(2);
    for (let i = 0; i < 100_000; i++) {
      const y = rng.float(-10, 10);
      const x = rng.float(-10, 10);
      const u = rng.float(-1, 1);
      expect(close(datan(y), Math.atan(y)), `atan ${y}`).toBe(true);
      expect(close(datan2(y, x), Math.atan2(y, x)), `atan2 ${y} ${x}`).toBe(true);
      expect(close(dasin(u), Math.asin(u)), `asin ${u}`).toBe(true);
      expect(close(dacos(u), Math.acos(u)), `acos ${u}`).toBe(true);
      expect(close(dhypot(x, y, u), Math.hypot(x, y, u)), `hypot`).toBe(true);
    }
    for (const [y, x] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
      [1e-9, -1],
      [-1e-9, -1],
    ] as const)
      expect(close(datan2(y, x), Math.atan2(y, x)), `atan2 ${y} ${x}`).toBe(true);
    for (const u of [-1, 1, 0]) {
      expect(close(dasin(u), Math.asin(u))).toBe(true);
      expect(close(dacos(u), Math.acos(u))).toBe(true);
    }
  });

  it('gives a fixed fingerprint (the lab e2e test checks the browser gives the same)', () => {
    expect(fingerprint()).toMatchSnapshot();
  });

  it('gives a fixed fingerprint for the dwellers routes (K7; the lab e2e test checks browsers)', () => {
    expect(livingFingerprint()).toMatchSnapshot();
  });
});
