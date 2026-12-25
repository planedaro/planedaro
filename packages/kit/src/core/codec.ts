/**
 * Share codes: recipe ⇄ short text for links ("#p2.…"), QR codes and files.
 *
 * Format: "p2." + base64url(deflate-raw(JSON)). Default values are left out before
 * compressing, so a fresh planet gives a very short code.
 *
 * Everything decoded here is untrusted: `decodePlanet()` size-limits the input, guards
 * against decompression bombs and always runs the result through `validatePlanet()`.
 */
import { defaultPlanet, type PlanetRecipe } from './recipe';
import { loadPacksOf } from './packs';
import { validatePlanet, type ValidationResult } from './validate';

/** Every planet share code starts with this ("p2.", recipe version 2). */
export const CODE_PREFIX = 'p2.';
/** Longest code accepted at all. */
export const MAX_CODE = 200_000;
/** Longest decompressed JSON accepted (bomb guard). */
export const MAX_JSON = 512 * 1024;
/** Codes up to this length are safe to put in a link; longer ones should go in a file. */
export const LINK_SAFE = 8_000;

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

/** Bytes → URL-safe base64 without padding (the alphabet of share codes). */
export function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** URL-safe base64 → bytes, or null when the text is not base64url. */
export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function pump(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** deflate-raw with the platform's CompressionStream (also used for galaxy codes). */
export async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return (await pump(s, Number.MAX_SAFE_INTEGER)) ?? new Uint8Array();
}

/** inflate-raw that stops past `limit` bytes (decompression-bomb guard); null on bad data. */
export async function inflate(bytes: Uint8Array, limit: number): Promise<Uint8Array | null> {
  const s = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return pump(s, limit);
}

/** Removes fields that equal the defaults (deep, for plain objects only). */
export function stripDefaults(value: unknown, def: unknown): unknown {
  if (JSON.stringify(value) === JSON.stringify(def)) return undefined;
  if (
    value &&
    def &&
    typeof value === 'object' &&
    typeof def === 'object' &&
    !Array.isArray(value) &&
    !Array.isArray(def)
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const s = stripDefaults(v, (def as Record<string, unknown>)[k]);
      if (s !== undefined) out[k] = s;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return value;
}

/** Fills defaults back in (inverse of stripDefaults), before validation. */
export function fillDefaults(value: unknown, def: unknown): unknown {
  if (value === undefined) return def;
  if (
    value &&
    def &&
    typeof value === 'object' &&
    typeof def === 'object' &&
    !Array.isArray(value) &&
    !Array.isArray(def)
  ) {
    const out: Record<string, unknown> = { ...(def as Record<string, unknown>) };
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = fillDefaults(v, (def as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

/** The recipe as compact JSON text with defaults left out (stable key order). */
export function compactJson(r: PlanetRecipe): string {
  const d = defaultPlanet(r.seed);
  const stripped = (stripDefaults(r, d) as Record<string, unknown> | undefined) ?? {};
  // Seed and version are always written, so a code is never ambiguous.
  return JSON.stringify({ v: r.v, seed: r.seed, ...stripped });
}

/** Result of `encodePlanet()`: the share code and whether it is short enough for a link. */
export interface Encoded {
  code: string;
  /** True if the code is short enough to share as a link. */
  linkSafe: boolean;
}

/** Recipe → share code. */
export async function encodePlanet(r: PlanetRecipe): Promise<Encoded> {
  const bytes = await deflate(enc.encode(compactJson(r)));
  const code = CODE_PREFIX + toBase64Url(bytes);
  return { code, linkSafe: code.length <= LINK_SAFE };
}

/**
 * Share code → validated recipe, or null if the code is not a planet code at all.
 * A leading "#" is ignored. Never throws.
 */
export async function decodePlanet(code: unknown): Promise<ValidationResult | null> {
  try {
    if (typeof code !== 'string') return null;
    const c = code.trim().replace(/^#/, '');
    if (!c.startsWith(CODE_PREFIX) || c.length > MAX_CODE) return null;
    const bytes = fromBase64Url(c.slice(CODE_PREFIX.length));
    if (!bytes || bytes.length === 0) return null;
    const json = await inflate(bytes, MAX_JSON);
    if (!json) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(dec.decode(json));
    } catch {
      return null;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    await loadPacksOf([parsed]);
    const seed = (parsed as { seed?: unknown }).seed;
    const def = defaultPlanet(typeof seed === 'number' ? seed : 1);
    return validatePlanet(fillDefaults(parsed, def));
  } catch {
    return null;
  }
}
