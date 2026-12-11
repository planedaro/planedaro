import { describe, expect, it } from 'vitest';
import { dcbrt, dexp, dlog, dpow, hash32, makeRng } from '../src/core/index';

// Like dsin/dcos: the deterministic versions must agree with the engine to within a few ulp.
const near = (a: number, b: number, ulps: number) =>
  Math.abs(a - b) <= ulps * Number.EPSILON * Math.max(Math.abs(b), Number.MIN_VALUE);

describe('deterministic exp, log, pow and cbrt', () => {
  it('matches Math.exp, log and cbrt over the whole double range', () => {
    const rng = makeRng(6);
    for (let i = 0; i < 100_000; i++) {
      const x = Math.exp(rng.float(-700, 700));
      const e = rng.float(-740, 709);
      expect(near(dlog(x), Math.log(x), 2), `log ${x}`).toBe(true);
      expect(near(dexp(e), Math.exp(e), 2), `exp ${e}`).toBe(true);
      expect(near(dcbrt(x), Math.cbrt(x), 2), `cbrt ${x}`).toBe(true);
      expect(near(dcbrt(-x), Math.cbrt(-x), 2), `cbrt ${-x}`).toBe(true);
    }
  });

  it('matches Math.pow for the colour curves (sRGB gamma 2.4)', () => {
    const rng = makeRng(7);
    for (let i = 0; i < 100_000; i++) {
      const u = rng.next();
      expect(near(dpow(u, 2.4), Math.pow(u, 2.4), 32), `pow ${u}`).toBe(true);
      expect(near(dpow(u, 1 / 2.4), Math.pow(u, 1 / 2.4), 32), `pow ${u}`).toBe(true);
    }
  });

  it('handles the edges', () => {
    expect(dlog(0)).toBe(-Infinity);
    expect(dlog(-1)).toBeNaN();
    expect(dlog(1)).toBe(0);
    expect(dlog(Infinity)).toBe(Infinity);
    expect(dlog(5e-324)).toBe(Math.log(5e-324));
    expect(dexp(0)).toBe(1);
    expect(dexp(-Infinity)).toBe(0);
    expect(dexp(Infinity)).toBe(Infinity);
    expect(dexp(1000)).toBe(Infinity);
    expect(dexp(-1000)).toBe(0);
    expect(dcbrt(27)).toBe(3);
    expect(dcbrt(-8)).toBe(-2);
    expect(dcbrt(0)).toBe(0);
    expect(Object.is(dcbrt(-0), -0)).toBe(true);
    expect(dcbrt(1e-310)).toBe(Math.cbrt(1e-310));
    expect(dpow(0, 2.4)).toBe(0);
    expect(dpow(1, 2.4)).toBe(1);
    expect(dpow(0.5, 0)).toBe(1);
    expect(dpow(-1, 2)).toBeNaN();
  });

  it('gives fixed bits (the same in every engine)', () => {
    const v = [dlog(0.3), dexp(-2.5), dpow(0.7, 2.4), dcbrt(0.123)];
    expect(v).toEqual([-1.2039728043259361, 0.0820849986238988, 0.42484968054675043, 0.49731898332685903]);
  });

  it('gives fixed bits over 10,000 inputs (any change to a constant or a step shows here)', () => {
    const rng = makeRng(8);
    const dv = new DataView(new ArrayBuffer(8));
    const words: number[] = [];
    const push = (x: number) => {
      dv.setFloat64(0, x);
      words.push(dv.getUint32(0), dv.getUint32(4));
    };
    for (let i = 0; i < 2500; i++) {
      const x = Math.exp(rng.float(-60, 60));
      const u = rng.next();
      push(dlog(x));
      push(dexp(rng.float(-60, 60)));
      push(dcbrt(x));
      push(dpow(u, 2.4));
    }
    expect(hash32(words.join(',')).toString(36)).toMatchSnapshot();
  });
});
