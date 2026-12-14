/**
 * Turns painted maps into a three.js material. Uses MeshStandardMaterial on purpose: it
 * renders with both WebGPU and WebGL 2 and exports to glTF without conversion.
 */
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type ColorSpace,
} from 'three';
import type { PaintedMaps } from './surface';

/** Canvas rows run top to bottom, texture rows bottom to top: flip once here. */
function texture(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  colorSpace: ColorSpace,
  wrap: boolean,
): DataTexture {
  const out = new Uint8Array(w * h * 4);
  const row = w * 4;
  for (let y = 0; y < h; y++) out.set(data.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  const t = new DataTexture(out, w, h);
  t.colorSpace = colorSpace;
  t.wrapS = wrap ? RepeatWrapping : t.wrapS;
  t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter; // DataTexture defaults to nearest, which looks blocky up close
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Options of `makeMaterial()`: texture repeat and wrapping. */
export interface MaterialOptions {
  /** Repeat the texture (objects); default 1 × 1. */
  repeat?: [number, number];
  /** Normal strength multiplier (default 1). */
  normalScale?: number;
  /** Glow strength when the material has an emissive map (default 1.4). */
  glow?: number;
  /** The maps wrap left to right (planet hulls). Default true. */
  wrapX?: boolean;
}

/** Builds a material from painted maps. Call `disposeMaterial` when you are done. */
export function makeMaterial(maps: PaintedMaps, opts: MaterialOptions = {}): MeshStandardMaterial {
  const { width: w, height: h } = maps;
  const wrap = opts.wrapX ?? true;
  const map = texture(maps.color, w, h, SRGBColorSpace, wrap);
  const normalMap = texture(maps.normal, w, h, NoColorSpace, wrap);
  const orm = texture(maps.orm, w, h, NoColorSpace, wrap);
  const m = new MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new Vector2(opts.normalScale ?? 1, opts.normalScale ?? 1),
    roughnessMap: orm,
    metalnessMap: orm,
    roughness: 1,
    metalness: 1,
  });
  if (maps.emissive) {
    m.emissiveMap = texture(maps.emissive, w, h, SRGBColorSpace, wrap);
    m.emissive.set(0xffffff);
    m.emissiveIntensity = opts.glow ?? 1.4;
  }
  if (opts.repeat) for (const t of [m.map, m.normalMap, orm, m.emissiveMap]) t?.repeat.set(...opts.repeat);
  return m;
}

/** Frees a material and every texture it holds (`Material.dispose()` alone leaves the textures). */
export function disposeMaterial(m: MeshStandardMaterial): void {
  for (const t of new Set([m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap])) t?.dispose();
  m.dispose();
}
