/**
 * Small textures and materials the galaxy draws with, made in plain JS (no canvas): they work in
 * Node tests and in workers, and they are the same everywhere.
 */
import {
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  MeshBasicMaterial,
  SpriteMaterial,
  SRGBColorSpace,
  type ColorRepresentation,
} from 'three';

const cache = new Map<string, DataTexture>();

/** A soft round glow: white in the middle, fading out (alpha), `size` × `size`. */
export function glowTexture(size = 64, falloff = 2.2): DataTexture {
  const key = `glow:${size}:${falloff}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
      const a = Math.pow(1 - d, falloff);
      const o = (y * size + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  return keep(key, data, size, size);
}

/** A thin bright streak along X (for beams and comet tails), alpha only. */
export function streakTexture(w = 64, h = 16): DataTexture {
  const key = `streak:${w}:${h}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const v = Math.abs((y + 0.5) / h - 0.5) * 2;
      const a = Math.pow(1 - u, 1.5) * Math.pow(Math.max(0, 1 - v), 2);
      const o = (y * w + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  return keep(key, data, w, h);
}

function keep(key: string, data: Uint8Array, w: number, h: number): DataTexture {
  const t = new DataTexture(data, w, h);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  // Shared by every galaxy on the page; never disposed with one of them.
  t.userData.shared = true;
  cache.set(key, t);
  return t;
}

/** Additive glow material for sprites (light that adds up, never darkens). */
export function glowSprite(color: ColorRepresentation, opacity = 1): SpriteMaterial {
  return new SpriteMaterial({
    map: glowTexture(),
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

/** Additive unlit material for meshes (beams, rings of light, plasma shells). */
export function glowMaterial(
  color: ColorRepresentation,
  opacity = 1,
  map: DataTexture | null = null,
): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    map,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
  });
}
