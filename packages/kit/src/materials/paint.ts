/**
 * Paints a material by id. Pure function: call it in a Web Worker (see `paint-worker.ts`)
 * or on the main thread. No three.js.
 */
import { tones } from './color';
import { getPainter } from './painters';
import { Surface, type PaintedMaps } from './surface';

/** What to paint: material id, colours, wear, seed and texture size. */
export interface PaintRequest {
  /** Material id, e.g. "copper-plates" (see BODY_MATERIALS or registerPainter). */
  material: string;
  main: string;
  accent: string;
  /** 0..1 */
  wear: number;
  seed: number;
  /** Default 1024 × 512 for a planet hull (wraps around), 512 × 512 for objects. */
  width?: number;
  height?: number;
  /** Seamless left/right edges. Default true. */
  wrapX?: boolean;
}

/** Painted maps (colour, normal, roughness, metalness, glow) and the time it took. */
export interface PaintResult extends PaintedMaps {
  /** Milliseconds spent painting. */
  ms: number;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Paints a material on the calling thread. Same request, same pixels, everywhere. */
export function paintMaterial(req: PaintRequest): PaintResult {
  const t0 = now();
  const spec = getPainter(req.material) ?? getPainter('rock');
  if (!spec) throw new Error('planedaro: no painters registered');
  const w = Math.max(16, Math.min(4096, Math.round(req.width ?? 1024)));
  const h = Math.max(16, Math.min(4096, Math.round(req.height ?? 512)));
  const s = new Surface(w, h, req.seed >>> 0, {
    wrapX: req.wrapX ?? true,
    rough: spec.rough,
    metal: spec.metal,
  });
  const wear = Math.min(1, Math.max(0, req.wear));
  const res = spec.paint(s, tones(req.main, req.accent), { wear }) ?? {};
  const maps = s.finish(res.normal ?? 2, res.bevel ?? 2);
  return { ...maps, ms: now() - t0 };
}

/** Transferable buffers of a result (for postMessage without copying). */
export function transferables(r: PaintedMaps): ArrayBuffer[] {
  const list = [r.color, r.normal, r.orm, r.emissive].filter((a): a is Uint8ClampedArray => a !== null);
  return list.map((a) => a.buffer as ArrayBuffer);
}
