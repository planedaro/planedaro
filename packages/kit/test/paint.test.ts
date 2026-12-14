import { describe, expect, it } from 'vitest';
import { BODY_MATERIALS } from '../src/core/index';
import { fingerprintRequest, mapsHash, paintFingerprint, paintMaterial } from '../src/materials/index';

// Since K6 the painters rasterise with our own code, not a browser canvas, so a texture can be
// tested in Node byte for byte. These hashes change only when a painter or the rasteriser is
// changed on purpose (then the snapshot is updated after looking at the craft page).

describe('material textures', () => {
  it('paints every material the same way twice', () => {
    for (const id of BODY_MATERIALS) {
      const a = paintMaterial(fingerprintRequest(id));
      const b = paintMaterial(fingerprintRequest(id));
      expect(mapsHash(a), id).toBe(mapsHash(b));
    }
  });

  it('gives fixed bytes for every material (hash per material)', () => {
    const hashes = Object.fromEntries(
      BODY_MATERIALS.map((id) => [id, mapsHash(paintMaterial(fingerprintRequest(id))).toString(36)]),
    );
    expect(hashes).toMatchSnapshot();
  });

  it('gives a fixed texture fingerprint (the lab e2e test checks every browser gives the same)', () => {
    expect(paintFingerprint()).toMatchSnapshot();
  });

  it('never paints a flat or broken texture', () => {
    for (const id of BODY_MATERIALS) {
      const m = paintMaterial({ ...fingerprintRequest(id), width: 256, height: 128 });
      const n = m.width * m.height;
      let sum = 0;
      let sum2 = 0;
      let bumps = 0;
      for (let i = 0; i < n; i++) {
        const v = (m.color[i * 4]! + m.color[i * 4 + 1]! + m.color[i * 4 + 2]!) / 3;
        sum += v;
        sum2 += v * v;
        if (Math.abs(m.normal[i * 4]! - 128) > 2 || Math.abs(m.normal[i * 4 + 1]! - 128) > 2) bumps++;
        expect(m.color[i * 4 + 3], id).toBe(255);
      }
      const sd = Math.sqrt(sum2 / n - (sum / n) * (sum / n));
      expect(sd, `${id} colour varies`).toBeGreaterThan(2);
      // Gas bands are smooth on purpose (clouds, not a solid surface).
      if (id !== 'gas-bands') expect(bumps / n, `${id} has relief`).toBeGreaterThan(0.02);
    }
  });

  it('wraps without a seam: the last and first columns differ no more than neighbouring columns', () => {
    for (const id of BODY_MATERIALS) {
      const m = paintMaterial({ ...fingerprintRequest(id), width: 256, height: 128 });
      const col = (x: number, y: number) => {
        const i = (y * m.width + x) * 4;
        return m.color[i]! + m.color[i + 1]! + m.color[i + 2]!;
      };
      const step = (x0: number, x1: number) => {
        let d = 0;
        for (let y = 0; y < m.height; y++) d += Math.abs(col(x1, y) - col(x0, y));
        return d;
      };
      let worst = 0;
      for (let x = 0; x + 1 < m.width; x++) worst = Math.max(worst, step(x, x + 1));
      // A seam would be the sharpest edge in the whole texture, and by a wide margin.
      expect(step(m.width - 1, 0), id).toBeLessThanOrEqual(worst);
    }
  });

  it('only fills the glow map when something glows', () => {
    const glowing = BODY_MATERIALS.filter((id) => paintMaterial(fingerprintRequest(id)).emissive !== null);
    expect(glowing).toMatchSnapshot();
  });
});
