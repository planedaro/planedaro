import { describe, expect, it } from 'vitest';
import { Path, fillCoverage, strokeCoverage, type Coverage } from '../src/materials/index';

const W = 64;
const H = 64;
const at = (c: Coverage, x: number, y: number) =>
  x < c.x0 || y < c.y0 || x >= c.x0 + c.w || y >= c.y0 + c.h ? 0 : c.a[(y - c.y0) * c.w + (x - c.x0)]!;
const total = (c: Coverage | null) => (c ? c.a.reduce((s, v) => s + Math.min(1, v), 0) : 0);
const shape = (fn: (p: Path) => void) => {
  const p = new Path();
  fn(p);
  return p;
};

describe('rasteriser: fill', () => {
  it('covers a pixel-aligned rectangle exactly', () => {
    const c = fillCoverage(
      shape((p) => p.rect(10, 12, 20, 8)),
      0,
      W,
      H,
    )!;
    expect(total(c)).toBeCloseTo(160, 6);
    expect(at(c, 10, 12)).toBe(1);
    expect(at(c, 29, 19)).toBe(1);
    expect(at(c, 30, 19)).toBe(0);
    expect(at(c, 9, 15)).toBe(0);
  });

  it('gives half coverage on a half-pixel edge', () => {
    const c = fillCoverage(
      shape((p) => p.rect(10.5, 10, 5, 4)),
      0,
      W,
      H,
    )!;
    expect(at(c, 10, 11)).toBeCloseTo(0.5, 6);
    expect(at(c, 11, 11)).toBe(1);
    expect(at(c, 15, 11)).toBeCloseTo(0.5, 6);
    expect(at(c, 16, 11)).toBe(0);
    expect(total(c)).toBeCloseTo(20, 6);
  });

  it('fills a circle with the right area', () => {
    for (const r of [3, 9.5, 20]) {
      const c = fillCoverage(
        shape((p) => p.arc(32, 32, r, 0, Math.PI * 2)),
        0,
        W,
        H,
      );
      expect(Math.abs(total(c) / (Math.PI * r * r) - 1), `r ${r}`).toBeLessThan(0.01);
    }
  });

  it('uses the non-zero winding rule like canvas', () => {
    // Two squares drawn the same way round overlap once, not twice.
    const same = fillCoverage(
      shape((p) => {
        p.rect(10, 10, 20, 20);
        p.rect(20, 20, 20, 20);
      }),
      0,
      W,
      H,
    )!;
    expect(at(same, 25, 25)).toBe(1);
    expect(total(same)).toBeCloseTo(700, 6);
    // A square drawn the other way round inside makes a hole.
    const hole = fillCoverage(
      shape((p) => {
        p.rect(10, 10, 30, 30);
        p.moveTo(20, 20);
        p.lineTo(20, 30);
        p.lineTo(30, 30);
        p.lineTo(30, 20);
        p.closePath();
      }),
      0,
      W,
      H,
    )!;
    expect(at(hole, 25, 25)).toBe(0);
    expect(total(hole)).toBeCloseTo(800, 6);
  });

  it('closes an open path for filling and draws arcs like canvas (half circle)', () => {
    const c = fillCoverage(
      shape((p) => p.arc(32, 32, 10, 0, Math.PI)),
      0,
      W,
      H,
    );
    expect(Math.abs(total(c) / ((Math.PI * 100) / 2) - 1)).toBeLessThan(0.01);
    // The lower half (canvas y grows downwards): nothing above the centre line.
    expect(at(c!, 32, 28)).toBe(0);
    expect(at(c!, 32, 36)).toBe(1);
  });

  it('applies translate to the points after it', () => {
    const c = fillCoverage(
      shape((p) => {
        p.translate(5, 0);
        p.rect(0, 0, 4, 4);
      }),
      0,
      W,
      H,
    )!;
    expect(at(c, 6, 1)).toBe(1);
    expect(at(c, 1, 1)).toBe(0);
  });

  it('clips to the surface and ignores empty or broken shapes', () => {
    expect(
      total(
        fillCoverage(
          shape((p) => p.rect(-10, -10, 15, 15)),
          0,
          W,
          H,
        ),
      ),
    ).toBeCloseTo(25, 6);
    expect(
      fillCoverage(
        shape((p) => p.rect(100, 100, 5, 5)),
        0,
        W,
        H,
      ),
    ).toBeNull();
    expect(fillCoverage(new Path(), 0, W, H)).toBeNull();
    expect(
      fillCoverage(
        shape((p) => p.arc(10, 10, Number.NaN, 0, 1)),
        0,
        W,
        H,
      ),
    ).toBeNull();
    expect(
      fillCoverage(
        shape((p) => p.rect(5, 5, Infinity, 5)),
        0,
        W,
        H,
      ),
    ).toBeNull();
  });
});

describe('rasteriser: stroke', () => {
  it('draws a line as wide as asked, with round caps', () => {
    const c = strokeCoverage(
      shape((p) => (p.moveTo(10, 32), p.lineTo(50, 32))),
      0,
      4,
      W,
      H,
    )!;
    expect(at(c, 30, 31)).toBe(1);
    expect(at(c, 30, 30)).toBe(1);
    expect(at(c, 30, 34)).toBeCloseTo(0, 6);
    // Area: 40 × 4 plus a round cap of radius 2 at each end.
    expect(Math.abs(total(c) / (40 * 4 + Math.PI * 4) - 1)).toBeLessThan(0.03);
  });

  it('does not add up where segments overlap', () => {
    const c = strokeCoverage(
      shape((p) => (p.moveTo(10, 10), p.lineTo(40, 40), p.lineTo(10, 40), p.lineTo(40, 10))),
      0,
      3,
      W,
      H,
    )!;
    expect(Math.max(...c.a)).toBeLessThanOrEqual(1);
  });

  it('fades lines thinner than a pixel instead of drawing them one pixel wide', () => {
    const c = strokeCoverage(
      shape((p) => (p.moveTo(10, 20.5), p.lineTo(50, 20.5))),
      0,
      0.3,
      W,
      H,
    )!;
    expect(at(c, 30, 20)).toBeCloseTo(0.3, 5);
    expect(total(c) / 40).toBeLessThan(0.5);
  });

  it('strokes the closing segment of a closed path', () => {
    const c = strokeCoverage(
      shape((p) => p.rect(10, 10, 20, 20)),
      0,
      2,
      W,
      H,
    )!;
    expect(at(c, 10, 20)).toBeGreaterThan(0.5); // left edge, drawn by closePath
  });
});

describe('rasteriser: wrap offset', () => {
  it('draws the same shape one width further when asked', () => {
    const p = shape((q) => q.rect(60, 10, 8, 4));
    const right = fillCoverage(p, 0, W, H)!;
    const left = fillCoverage(p, -W, W, H)!;
    expect(total(right) + total(left)).toBeCloseTo(32, 6);
    expect(at(left, 2, 11)).toBe(1);
  });
});
