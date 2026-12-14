/**
 * Vertex weathering: dirt that gathers low and in a few patches, applied as vertex colours,
 * so even untextured parts look used. Multiply with the material colour (vertexColors: true).
 */
import { BufferAttribute, type BufferGeometry } from 'three';
import { makeNoise3 } from '../core/noise';

/** Options of `weather()`: how worn, and the seed. */
export interface WeatherOptions {
  /** 0..1 */
  amount: number;
  seed: number;
  /** Size of the dirt patches in world units (default 0.05). */
  patch?: number;
}

/** Wears a geometry: pushes its vertices slightly with seeded noise so edges look used, not machine-cut. */
export function weather(g: BufferGeometry, o: WeatherOptions): BufferGeometry {
  const p = g.getAttribute('position') as BufferAttribute;
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const hgt = Math.max(1e-6, bb.max.y - bb.min.y);
  const noise = makeNoise3(o.seed);
  const f = 1 / (o.patch ?? 0.05);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const low = 1 - (y - bb.min.y) / hgt;
    const n = noise(x * f, y * f, z * f) * 0.5 + 0.5;
    const k = 1 - o.amount * (0.35 * low * low + 0.25 * n);
    col[i * 3] = k;
    col[i * 3 + 1] = k * 0.98;
    col[i * 3 + 2] = k * 0.95;
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}
