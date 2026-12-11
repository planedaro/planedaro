import { BODY_MATERIALS } from '../core/catalog';
import { paintMaterial, type PaintRequest } from './paint';
import type { PaintedMaps } from './surface';

/** FNV-1a over the bytes of every map: changes if a single byte changes. */
export function mapsHash(m: PaintedMaps): number {
  let h = 0x811c9dc5;
  for (const a of [m.color, m.normal, m.orm, m.emissive]) {
    if (!a) {
      h = Math.imul(h ^ 0xff, 0x01000193);
      continue;
    }
    for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i]!, 0x01000193);
  }
  return h >>> 0;
}

/** The small, fixed request the texture fingerprint paints for one material. */
export function fingerprintRequest(material: string): PaintRequest {
  return { material, main: '#b5673a', accent: '#c9a24e', wear: 0.6, seed: 2026, width: 128, height: 64 };
}

/**
 * A short code that changes if this engine paints any built-in material differently by even one
 * byte. Every browser and Node must give the same code (the lab e2e test compares them).
 */
export function paintFingerprint(): string {
  let h = 0x811c9dc5;
  for (const id of BODY_MATERIALS)
    h = Math.imul(h ^ mapsHash(paintMaterial(fingerprintRequest(id))), 0x01000193);
  return (h >>> 0).toString(36);
}
