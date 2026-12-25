/**
 * Creature skins (K7). Animals keep their own natural colours (a ginger cat stays ginger on a
 * neon planet), but they are made of the style's figurine material: cloth on a steam-copper
 * planet, hatching in ink, folded paper in origami, felt on a knitted planet. That keeps them
 * part of the same toy world.
 *
 * Only the coat is painted (one texture per creature kind and coat colour). The belly and the
 * small accent (nose, beak, socks) are plain materials: they are too small to show a texture,
 * and every painted texture costs time on a computer without a graphics card.
 */
import { MeshStandardMaterial } from 'three';

/** The figurine painter of each style (unknown styles use cloth). */
export const FIGURINE: Record<string, string> = {
  'steam-copper': 'canvas-cloth',
  ink: 'ink-hatch',
  origami: 'folded-paper',
  'art-deco': 'lacquer',
  crystal: 'frosted-glass',
  'stone-clay': 'terracotta',
  'neon-night': 'lacquer',
  knit: 'felt',
};

/** The colours of one coat: fur (or feathers, shell), belly and a small accent. */
export interface SkinColors {
  fur: string;
  belly: string;
  accent: string;
}

/** Natural colours per creature family and coat parameter ('' when the family has no coat). */
const COATS: Record<string, Record<string, SkinColors>> = {
  cat: {
    ginger: { fur: '#d4843f', belly: '#f2e6d2', accent: '#e39a9a' },
    grey: { fur: '#8e9198', belly: '#e4e2de', accent: '#d99595' },
    black: { fur: '#2f2c2e', belly: '#4a4547', accent: '#c98b8b' },
    cream: { fur: '#e6d4b0', belly: '#f6efe2', accent: '#e0a0a0' },
  },
  dog: {
    brown: { fur: '#8a5a36', belly: '#ecdcc0', accent: '#5e3b22' },
    cream: { fur: '#e0c99c', belly: '#f4ead8', accent: '#b8955f' },
    black: { fur: '#2e2b2b', belly: '#c9b79a', accent: '#1f1d1d' },
    grey: { fur: '#8f9094', belly: '#e2e0dc', accent: '#5f6064' },
  },
  fox: { '': { fur: '#cf6a2c', belly: '#f3eadc', accent: '#2d2420' } },
  snail: { '': { fur: '#b8864e', belly: '#cdbd9f', accent: '#7a5230' } },
  owl: { '': { fur: '#8a6a4a', belly: '#e6d5b6', accent: '#e0a33a' } },
  bird: {
    blue: { fur: '#3f7cc4', belly: '#f1ead8', accent: '#e39a3a' },
    red: { fur: '#c8463e', belly: '#f1e3d0', accent: '#e8b33a' },
    yellow: { fur: '#e6c03e', belly: '#f6efd8', accent: '#e07a2e' },
    green: { fur: '#5aa05a', belly: '#eef0d8', accent: '#e39a3a' },
  },
  fish: {
    gold: { fur: '#ee992c', belly: '#f6e8d0', accent: '#e06a2a' },
    silver: { fur: '#b4c0cc', belly: '#eef2f4', accent: '#7f90a2' },
  },
  bowl: { '': { fur: '#ee8a2c', belly: '#f6e8d0', accent: '#ee7a24' } },
};

/**
 * Gives a creature family its coats: colours per value of its `coat` parameter ('' for a family
 * with one coat). `registerPack()` does this for the families of a pack.
 */
export function registerCoats(family: string, coats: Record<string, SkinColors>): void {
  COATS[family] = coats;
}

/** The coat parameter of a family ('' for one-coat families). */
export function coatKey(family: string, params: Record<string, unknown>): string {
  const own = COATS[family];
  if (!own) return '';
  for (const key of ['coat', 'plumage', 'scale']) {
    const v = params[key];
    if (typeof v === 'string' && own[v]) return v;
  }
  return own[''] ? '' : Object.keys(own)[0]!;
}

/** The colours of a creature, or undefined for families without a skin (robot, buildings). */
export function skinColors(family: string, coat: string): SkinColors | undefined {
  return COATS[family]?.[coat];
}

/** A plain material for the belly or accent, matte like the figurine it belongs to. */
export function plainSkin(color: string, style: string): MeshStandardMaterial {
  const glossy = style === 'art-deco' || style === 'neon-night' || style === 'crystal';
  const m = new MeshStandardMaterial({ color, roughness: glossy ? 0.35 : 0.85, metalness: 0 });
  m.name = 'skin';
  return m;
}

/** See-through glass for the fish bowl (drawn after solid things, writes no depth). */
export function clearGlassMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    color: '#cfe8f0',
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  m.name = 'clear-glass';
  return m;
}
