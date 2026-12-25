/**
 * Planet files: write a recipe as a readable `.planet.json`, and read a planet back from
 * whatever a person drops or pastes: a share code, a link, JSON text, a `.planet.json`, a PNG
 * picture or a GLB model made by the kit (both carry the share code inside).
 *
 * `readPlanet()` never throws: anything it cannot read gives `null`, and every recipe it finds
 * goes through `validatePlanet()`.
 */
import { CODE_PREFIX, MAX_CODE, MAX_JSON, decodePlanet } from './codec';
import type { PlanetRecipe } from './recipe';
import { loadPacksOf } from './packs';
import { validatePlanet, type ValidationResult } from './validate';
import { isPng, readPngText } from './png';
import {
  GALAXY_CODE_PREFIX,
  MAX_GALAXY_JSON,
  decodeGalaxy,
  loadPacksOfGalaxy,
  validateGalaxy,
  type GalaxyRecipe,
  type GalaxyValidation,
} from './galaxy';

/** Largest file `readPlanet()` looks at (a 4096 px PNG is ~30 MB). */
export const MAX_FILE = 64 * 1024 * 1024;
/** Key under `asset.extras` of a GLB where the kit stores the share code. */
export const GLB_EXTRAS_KEY = 'planedaro';

/** The recipe as indented JSON, ready to save as a `.planet.json` file. */
export function toPlanetJson(r: PlanetRecipe): string {
  return `${JSON.stringify(r, null, 2)}\n`;
}

const FOLD: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  i̇: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  â: 'a',
  î: 'i',
  û: 'u',
};

/**
 * A safe file name from the planet's name: "Güneş Bahçesi" → "gunes-bahcesi". Letters outside
 * a-z are folded or dropped; an empty result becomes "planet". No extension.
 */
export function planetSlug(name: string): string {
  const s = name
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c] ?? c)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s || 'planet';
}

/** Suggested file names for a planet's downloads. */
export function planetFileNames(r: PlanetRecipe): {
  json: string;
  png: string;
  card: string;
  svg: string;
  glb: string;
} {
  const s = planetSlug(r.name);
  return {
    json: `${s}.planet.json`,
    png: `${s}.png`,
    card: `${s}-card.png`,
    svg: `${s}-card.svg`,
    glb: `${s}.glb`,
  };
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

/** The share code a kit-made GLB carries in `asset.extras`, or null. */
export function readGlbCode(bytes: Uint8Array): string | null {
  if (bytes.length < 20) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) return null;
  const total = dv.getUint32(8, true);
  if (total > bytes.length || total < 20) return null;
  const jsonLen = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a || jsonLen > total - 20 || jsonLen > MAX_JSON * 8) return null;
  try {
    const json = JSON.parse(utf8.decode(bytes.subarray(20, 20 + jsonLen))) as {
      asset?: { extras?: Record<string, unknown> };
    };
    const code = json.asset?.extras?.[GLB_EXTRAS_KEY];
    // A planet code, or a galaxy code (a site may export a galaxy scene with its code inside).
    return typeof code === 'string' && (code.startsWith(CODE_PREFIX) || code.startsWith(GALAXY_CODE_PREFIX))
      ? code
      : null;
  } catch {
    return null;
  }
}

/** What `readPlanet()` found the planet in: a share code, a link, JSON, a PNG or a GLB. */
export type PlanetSource = 'code' | 'link' | 'json' | 'png' | 'glb';
/** Result of `readPlanet()`: the validated recipe, its warnings and where it came from. */
export interface ReadPlanetResult extends ValidationResult {
  /** What the input turned out to be. */
  source: PlanetSource;
}

async function fromText(text: string): Promise<ReadPlanetResult | null> {
  const t = text.trim();
  if (t.length === 0) return null;
  if (t.startsWith('{')) {
    if (t.length > MAX_JSON) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(t);
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if ((parsed as { kind?: unknown }).kind !== 'planet') return null;
    await loadPacksOf([parsed]);
    return { ...validatePlanet(parsed), source: 'json' };
  }
  if (t.length > MAX_CODE + 2048) return null;
  if (t.startsWith(CODE_PREFIX) || t.startsWith(`#${CODE_PREFIX}`)) {
    const r = await decodePlanet(t);
    return r && { ...r, source: 'code' };
  }
  // A link: the code is the part after "#".
  const hash = t.indexOf(`#${CODE_PREFIX}`);
  if (hash >= 0) {
    const r = await decodePlanet(t.slice(hash + 1).split(/[\s&]/)[0]);
    return r && { ...r, source: 'link' };
  }
  return null;
}

/**
 * Reads a planet from a share code, a link, JSON text, or the bytes of a `.planet.json`, PNG or
 * GLB file (a `Blob`/`File` works too). Null if no planet is in it.
 */
export async function readPlanet(
  input: string | Uint8Array | ArrayBuffer | Blob,
): Promise<ReadPlanetResult | null> {
  try {
    if (typeof input === 'string') return await fromText(input);
    let bytes: Uint8Array;
    if (input instanceof Uint8Array) bytes = input;
    else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
    else if (typeof Blob !== 'undefined' && input instanceof Blob) {
      if (input.size > MAX_FILE) return null;
      bytes = new Uint8Array(await input.arrayBuffer());
    } else return null;
    if (bytes.length > MAX_FILE) return null;
    if (isPng(bytes)) {
      const code = readPngText(bytes);
      const r = code ? await decodePlanet(code) : null;
      return r && { ...r, source: 'png' };
    }
    const glb = readGlbCode(bytes);
    if (glb) {
      const r = await decodePlanet(glb);
      return r && { ...r, source: 'glb' };
    }
    if (bytes.length > MAX_JSON) return null;
    let text: string;
    try {
      text = utf8.decode(bytes);
    } catch {
      return null;
    }
    return await fromText(text.replace(/^﻿/, ''));
  } catch {
    return null;
  }
}

/** Result of `readGalaxy()`: the validated galaxy, its warnings and where it came from. */
export interface ReadGalaxyResult extends GalaxyValidation {
  source: PlanetSource;
}

/** Galaxy as a pretty `.galaxy.json` file (the full recipe, planets inside). */
export function toGalaxyJson(g: GalaxyRecipe): string {
  return JSON.stringify(g, null, 2) + '\n';
}

async function galaxyFromText(text: string): Promise<ReadGalaxyResult | null> {
  const t = text.trim().replace(/^﻿/, '');
  if (!t) return null;
  if (t.startsWith('{')) {
    if (t.length > MAX_GALAXY_JSON) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(t);
    } catch {
      return null;
    }
    if (!parsed || typeof parsed !== 'object' || (parsed as { kind?: unknown }).kind !== 'galaxy')
      return null;
    await loadPacksOfGalaxy(parsed);
    return { ...validateGalaxy(parsed), source: 'json' };
  }
  if (t.startsWith(GALAXY_CODE_PREFIX) || t.startsWith(`#${GALAXY_CODE_PREFIX}`)) {
    const r = await decodeGalaxy(t);
    return r && { ...r, source: 'code' };
  }
  const hash = t.indexOf(`#${GALAXY_CODE_PREFIX}`);
  if (hash >= 0) {
    const r = await decodeGalaxy(t.slice(hash + 1).split(/[\s&]/)[0]);
    return r && { ...r, source: 'link' };
  }
  return null;
}

/**
 * Reads a galaxy from a code, a link, JSON text, or the bytes of a `.galaxy.json`, a galaxy card
 * PNG or a galaxy GLB (the code is stored the same way as a planet's). Null if none. Never throws.
 */
export async function readGalaxy(
  input: string | Uint8Array | ArrayBuffer | Blob,
): Promise<ReadGalaxyResult | null> {
  try {
    if (typeof input === 'string') return await galaxyFromText(input);
    let bytes: Uint8Array;
    if (input instanceof Uint8Array) bytes = input;
    else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
    else if (typeof Blob !== 'undefined' && input instanceof Blob) {
      if (input.size > MAX_FILE) return null;
      bytes = new Uint8Array(await input.arrayBuffer());
    } else return null;
    if (bytes.length > MAX_FILE) return null;
    if (isPng(bytes)) {
      const code = readPngText(bytes);
      const r = code ? await decodeGalaxy(code) : null;
      return r && { ...r, source: 'png' };
    }
    const glb = readGlbCode(bytes);
    if (glb) {
      const r = await decodeGalaxy(glb);
      return r && { ...r, source: 'glb' };
    }
    if (bytes.length > MAX_GALAXY_JSON) return null;
    let text: string;
    try {
      text = utf8.decode(bytes);
    } catch {
      return null;
    }
    return await galaxyFromText(text);
  } catch {
    return null;
  }
}

/** File names for a galaxy (same slug rules as planets). */
export function galaxyFileNames(g: GalaxyRecipe): { json: string; card: string; svg: string } {
  const s = planetSlug(g.name || 'galaxy');
  return { json: `${s}.galaxy.json`, card: `${s}-galaxy-card.png`, svg: `${s}-galaxy-card.svg` };
}
