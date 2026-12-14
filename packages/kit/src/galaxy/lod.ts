/**
 * Level of detail for galaxy planets (four levels). Pure numbers, no three.js,
 * so the rules are tested in Node.
 *
 *   far    a dot: one instance of a shared InstancedMesh (all far planets = one draw call)
 *   mid    the hull alone: a small sphere with a small painted hull texture
 *   near   the full planet, built at low detail (objects, creatures, rings, moons)
 *   focus  the planet the visitor tapped: built at medium detail, can be poked
 *
 * A planet's level comes from how big it looks on screen (its diameter in CSS pixels). The
 * thresholds have a gap (hysteresis), so a planet sitting on a border does not flip every frame.
 * Full builds are expensive (painting + geometry), so at most `NEAR_LIMIT` planets are near at
 * once, the biggest first; the rest stay mid until a slot frees. Built planets are kept in a
 * small cache (`LruCache`), so zooming out and back in does not build them again.
 */

export type Lod = 'far' | 'mid' | 'near' | 'focus';

/** Detail levels from least to most: far, mid, near, focus. */
export const LOD_ORDER: readonly Lod[] = ['far', 'mid', 'near', 'focus'];

/** Screen diameters (CSS px) where a planet goes up a level; it comes down at `× LOD_HYSTERESIS`. */
export const LOD_UP = { mid: 12, near: 72 } as const;
/** A planet goes down a level only below this share of the size that took it up, so it does not flicker between levels. */
export const LOD_HYSTERESIS = 0.75;
/**
 * Full planets at once (near + focus). A planet up close may use up to 120 draw calls (plan,
 * section 10), so three keep a zoomed-in galaxy under ~450 calls with the hulls and the centre.
 */
export const NEAR_LIMIT = 3;
/** Built planets kept after they leave the near level (bounded memory, quick zoom back). */
export const BUILT_CACHE = 6;

/** Diameter in CSS px of a sphere of `diameter` units at `distance`, for a vertical fov (deg). */
export function screenDiameter(
  diameter: number,
  distance: number,
  fovDeg: number,
  viewHeight: number,
): number {
  if (!(distance > 0) || !(viewHeight > 0)) return 0;
  const half = Math.tan(((fovDeg > 1 && fovDeg < 179 ? fovDeg : 45) * Math.PI) / 360);
  return (diameter / (2 * distance * half)) * viewHeight;
}

/** The level a size asks for, given the level the planet has now (hysteresis). */
export function lodForSize(px: number, current: Lod = 'far'): Lod {
  const s = Number.isFinite(px) ? px : 0;
  const rank = LOD_ORDER.indexOf(current === 'focus' ? 'near' : current);
  const nearAt = rank >= 2 ? LOD_UP.near * LOD_HYSTERESIS : LOD_UP.near;
  const midAt = rank >= 1 ? LOD_UP.mid * LOD_HYSTERESIS : LOD_UP.mid;
  if (s >= nearAt) return 'near';
  if (s >= midAt) return 'mid';
  return 'far';
}

/** What `assignLods()` needs per planet: its size on screen and whether it is the focus. */
export interface LodInput {
  /** Screen diameter (CSS px); 0 or less when behind the camera or off screen. */
  px: number;
  current: Lod;
}

/**
 * Levels for all planets at once. `focus` (an index or -1) is always the focus level. Of the
 * planets that ask for near, the biggest `limit - (focus ? 1 : 0)` get it; the others get mid.
 */
export function assignLods(list: readonly LodInput[], focus = -1, limit = NEAR_LIMIT): Lod[] {
  const out: Lod[] = list.map((p) => lodForSize(p.px, p.current));
  const wanting: number[] = [];
  for (let i = 0; i < out.length; i++) {
    if (i === focus) out[i] = 'focus';
    else if (out[i] === 'near') wanting.push(i);
  }
  // Stable: bigger first, then the lower index.
  wanting.sort((a, b) => list[b]!.px - list[a]!.px || a - b);
  const slots = Math.max(0, limit - (focus >= 0 && focus < out.length ? 1 : 0));
  for (let k = slots; k < wanting.length; k++) out[wanting[k]!] = 'mid';
  return out;
}

/**
 * A small least-recently-used cache. `onEvict` runs for a value pushed out (dispose it there).
 * `get` refreshes an entry; `peek` does not.
 */
export class LruCache<K, V> {
  readonly #map = new Map<K, V>();
  readonly #limit: number;
  readonly #onEvict: (key: K, value: V) => void;

  constructor(limit: number, onEvict: (key: K, value: V) => void = () => undefined) {
    this.#limit = Math.max(1, Math.floor(limit));
    this.#onEvict = onEvict;
  }

  get size(): number {
    return this.#map.size;
  }

  has(key: K): boolean {
    return this.#map.has(key);
  }

  peek(key: K): V | undefined {
    return this.#map.get(key);
  }

  get(key: K): V | undefined {
    if (!this.#map.has(key)) return undefined;
    const v = this.#map.get(key)!;
    this.#map.delete(key);
    this.#map.set(key, v);
    return v;
  }

  /** Adds or refreshes; evicts the oldest entries beyond the limit, except keys in `keep`. */
  set(key: K, value: V, keep: ReadonlySet<K> = new Set()): void {
    const old = this.#map.get(key);
    if (this.#map.has(key)) this.#map.delete(key);
    if (old !== undefined && old !== value) this.#onEvict(key, old);
    this.#map.set(key, value);
    this.trim(keep);
  }

  /** Evicts oldest entries until the limit holds (entries in `keep` are skipped). */
  trim(keep: ReadonlySet<K> = new Set()): void {
    if (this.#map.size <= this.#limit) return;
    // Deleting the entry being visited is safe while iterating a Map.
    for (const [k, v] of this.#map) {
      if (this.#map.size <= this.#limit) break;
      if (keep.has(k)) continue;
      this.#map.delete(k);
      this.#onEvict(k, v);
    }
  }

  delete(key: K): boolean {
    if (!this.#map.has(key)) return false;
    const v = this.#map.get(key)!;
    this.#map.delete(key);
    this.#onEvict(key, v);
    return true;
  }

  clear(): void {
    for (const [k, v] of this.#map) {
      this.#map.delete(k);
      this.#onEvict(k, v);
    }
  }

  keys(): K[] {
    return [...this.#map.keys()];
  }
}
