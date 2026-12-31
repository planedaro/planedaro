/**
 * Galaxy recipes (K9): a centre built from modules and planets on orbits. A galaxy carries its
 * planets' recipes inside it (no links to elsewhere), so one code or file brings back the whole
 * galaxy.
 *
 *   {
 *     "v": 1, "kind": "galaxy", "seed": 77120394, "name": "Kış Bahçesi", "by": "", "born": null,
 *     "center": { "core": "lantern-star", "crown": "beams", "surround": "dust-belt",
 *                 "color": "#ffd27a", "accent": "#7fa8ff" },
 *     "dust": { "shape": "spiral", "tint": "#cdb8ff" },
 *     "speed": "kepler",
 *     "orbits": [ { "r": 6, "phase": 0.11, "tilt": 0.01, "dir": 1, "planet": { …planet recipe… } } ]
 *   }
 *
 * Same rules as planets: everything decoded is untrusted and goes through `validateGalaxy()`;
 * recipe maths uses exact operations only (`dmath`), so a galaxy is the same in every browser.
 */
import { dcos, dsin } from './dmath';
import { hash32, makeRng, mix32, subSeed } from './rng';
import { defaultPlanet, type Hex, type PlanetRecipe } from './recipe';
import { cleanHex, cleanName, clampNumber, validatePlanet } from './validate';
import { CATALOG_ALPHABET } from './derive';
import { loadPacksOf } from './packs';
import { compactJson, deflate, fillDefaults, fromBase64Url, inflate, MAX_CODE, toBase64Url } from './codec';

/** Centre modules (lists only grow at the end, like every catalogue list). */
export const GALAXY_CORES = [
  'sun',
  'binary',
  'pulsar',
  'black-hole',
  'nebula-heart',
  'crystal',
  'clockwork-sun',
  'lantern-star',
] as const;
/** Looks of the light around a galaxy's centre. */
export const GALAXY_CROWNS = ['none', 'flare', 'beams', 'halo-ring', 'plasma', 'petals'] as const;
/** What circles close around a galaxy's centre. */
export const GALAXY_SURROUNDS = [
  'none',
  'dust-belt',
  'comet-shower',
  'trinkets',
  'asteroids',
  'aurora',
] as const;
/** Shapes of a galaxy's dust: none, spiral, elliptic or irregular. */
export const DUST_SHAPES = ['none', 'spiral', 'elliptic', 'irregular'] as const;
/** How orbit speeds are set: `kepler` (outer planets slower) or `free` (each orbit its own). */
export const ORBIT_SPEEDS = ['kepler', 'free'] as const;

/** Limits the galaxy validator keeps: planets, orbit radii, tilt and speed. */
export const GALAXY_LIMITS = {
  /** A galaxy holds at most this many planets (the target is 100 drawn smoothly on a mid-range phone). */
  orbits: 128,
  rMin: 3,
  rMax: 90,
  /** Orbit tilt in turns. */
  tiltMax: 0.08,
  /** Free-mode speed in turns per minute. */
  speedMax: 2,
} as const;

/** The centre of a galaxy, made of four modules: core, crown, surround and colours. */
export interface GalaxyCenter {
  core: string;
  crown: string;
  surround: string;
  color: Hex;
  accent: Hex;
}

/** One planet on its orbit: radius, start angle, tilt, speed and the planet's recipe. */
export interface GalaxyOrbit {
  /** Orbit radius in galaxy units (a planet is about 0.5 across at the galaxy's own scale). */
  r: number;
  /** Start angle in turns, 0..1. */
  phase: number;
  /** Tilt of the orbit plane in turns. */
  tilt: number;
  /** 1 = counter-clockwise seen from above, -1 = the other way. */
  dir: 1 | -1;
  /** Turns per minute in "free" mode (ignored with Kepler speeds). */
  speed: number;
  planet: PlanetRecipe;
}

/** A whole galaxy as data: name, maker, centre, dust and up to 128 planets on orbits. */
export interface GalaxyRecipe {
  v: 1;
  kind: 'galaxy';
  seed: number;
  name: string;
  by: string;
  born: string | null;
  center: GalaxyCenter;
  dust: { shape: string; tint: Hex };
  speed: string;
  /**
   * 0.4: true for a family tree: thin lines join every crossed planet to its parents (see
   * `familyLinks()` and `mixFamily()`). Left out otherwise, so older galaxies keep their code.
   */
  family?: true;
  orbits: GalaxyOrbit[];
}

/** Result of `validateGalaxy()`: a safe galaxy and notes about what was changed. */
export interface GalaxyValidation {
  galaxy: GalaxyRecipe;
  warnings: string[];
}

/** An empty galaxy with a plain centre, from a seed. */
export function defaultGalaxy(seed = 1): GalaxyRecipe {
  return {
    v: 1,
    kind: 'galaxy',
    seed: seed >>> 0,
    name: '',
    by: '',
    born: null,
    center: { core: 'sun', crown: 'flare', surround: 'dust-belt', color: '#ffcf70', accent: '#ff8a3d' },
    dust: { shape: 'spiral', tint: '#b9a8ff' },
    speed: 'kepler',
    orbits: [],
  };
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const BORN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/** A value in a warning: strings as they are (cut), anything else by its type. */
const shown = (x: unknown, max: number) =>
  typeof x === 'string'
    ? x.slice(0, max)
    : typeof x === 'number' || typeof x === 'boolean'
      ? String(x)
      : typeof x;

/**
 * Untrusted input → a valid galaxy. Never throws; unknown or broken parts fall back to defaults
 * with a warning. Every planet goes through `validatePlanet()`.
 */
export function validateGalaxy(input: unknown): GalaxyValidation {
  const warnings: string[] = [];
  const warn = (w: string) => {
    if (warnings.length < 50) warnings.push(w);
  };
  const raw = isObj(input) ? input : {};
  if (!isObj(input)) warn('not an object; using an empty galaxy');
  if (raw.kind !== undefined && raw.kind !== 'galaxy') warn(`kind "${shown(raw.kind, 16)}" is not galaxy`);
  const seed = typeof raw.seed === 'number' && Number.isFinite(raw.seed) ? raw.seed >>> 0 : 1;
  const d = defaultGalaxy(seed);
  const pick = (list: readonly string[], x: unknown, fallback: string, label: string): string => {
    if (typeof x === 'string' && list.includes(x)) return x;
    if (x !== undefined) warn(`unknown ${label} "${shown(x, 24)}"`);
    return fallback;
  };
  const c = isObj(raw.center) ? raw.center : {};
  const center: GalaxyCenter = {
    core: pick(GALAXY_CORES, c.core, d.center.core, 'core'),
    crown: pick(GALAXY_CROWNS, c.crown, d.center.crown, 'crown'),
    surround: pick(GALAXY_SURROUNDS, c.surround, d.center.surround, 'surround'),
    color: cleanHex(c.color) ?? d.center.color,
    accent: cleanHex(c.accent) ?? d.center.accent,
  };
  const dr = isObj(raw.dust) ? raw.dust : {};
  const dust = {
    shape: pick(DUST_SHAPES, dr.shape, d.dust.shape, 'dust shape'),
    tint: cleanHex(dr.tint) ?? d.dust.tint,
  };
  const orbits: GalaxyOrbit[] = [];
  const list = Array.isArray(raw.orbits) ? raw.orbits : [];
  if (list.length > GALAXY_LIMITS.orbits) warn(`only ${GALAXY_LIMITS.orbits} planets kept`);
  for (const o of list.slice(0, GALAXY_LIMITS.orbits)) {
    if (!isObj(o)) {
      warn('an orbit that is not an object was left out');
      continue;
    }
    const v = validatePlanet(o.planet);
    if (v.warnings.length) warn(`planet ${orbits.length + 1}: ${v.warnings.length} fix(es)`);
    orbits.push({
      r: clampNumber(
        o.r,
        GALAXY_LIMITS.rMin,
        GALAXY_LIMITS.rMax,
        GALAXY_LIMITS.rMin + orbits.length * 1.2,
        0.01,
      ),
      phase: clampNumber(o.phase, 0, 1, 0, 0.001) % 1,
      tilt: clampNumber(o.tilt, -GALAXY_LIMITS.tiltMax, GALAXY_LIMITS.tiltMax, 0, 0.001),
      dir: o.dir === -1 ? -1 : 1,
      speed: clampNumber(o.speed, 0, GALAXY_LIMITS.speedMax, 0.25, 0.01),
      planet: v.recipe,
    });
  }
  return {
    galaxy: {
      v: 1,
      kind: 'galaxy',
      seed,
      name: cleanName(raw.name),
      by: cleanName(raw.by, 32),
      born: typeof raw.born === 'string' && BORN.test(raw.born) ? raw.born : null,
      center,
      dust,
      speed: pick(ORBIT_SPEEDS, raw.speed, d.speed, 'speed'),
      ...(raw.family === true ? { family: true as const } : {}),
      orbits,
    },
    warnings,
  };
}

// --- share codes -----------------------------------------------------------------------------

/** Every galaxy share code starts with this ("g1."). */
export const GALAXY_CODE_PREFIX = 'g1.';
/** A galaxy may hold 128 planets: its JSON may be much bigger than a planet's. */
export const MAX_GALAXY_JSON = 8 * 1024 * 1024;
/** Longest galaxy share code accepted. */
export const MAX_GALAXY_CODE = 4 * 1024 * 1024;

/** Galaxy as compact JSON: each planet with its defaults left out (as in its own code). */
export function galaxyJson(g: GalaxyRecipe): string {
  const orbits = g.orbits.map(
    (o) =>
      `{"r":${o.r},"phase":${o.phase},"tilt":${o.tilt},"dir":${o.dir},"speed":${o.speed},"planet":${compactJson(o.planet)}}`,
  );
  const { orbits: _o, ...head } = g;
  return `${JSON.stringify(head).slice(0, -1)},"orbits":[${orbits.join(',')}]}`;
}

/** Galaxy → share code ("g1." + base64url of the compressed JSON). */
export async function encodeGalaxy(g: GalaxyRecipe): Promise<string> {
  const bytes = await deflate(new TextEncoder().encode(galaxyJson(g)));
  return GALAXY_CODE_PREFIX + toBase64Url(bytes);
}

/** Loads the packs that the planets of an untrusted, parsed galaxy name (see `loadPacks()`). */
export async function loadPacksOfGalaxy(raw: unknown): Promise<void> {
  const orbits = isObj(raw) && Array.isArray(raw.orbits) ? raw.orbits : [];
  await loadPacksOf(orbits.slice(0, GALAXY_LIMITS.orbits).map((o) => (isObj(o) ? o.planet : null)));
}

/** Share code → validated galaxy, or null if it is not a galaxy code. Never throws. */
export async function decodeGalaxy(code: unknown): Promise<GalaxyValidation | null> {
  try {
    if (typeof code !== 'string') return null;
    const c = code.trim().replace(/^#/, '');
    if (!c.startsWith(GALAXY_CODE_PREFIX) || c.length > Math.max(MAX_CODE, MAX_GALAXY_CODE)) return null;
    const bytes = fromBase64Url(c.slice(GALAXY_CODE_PREFIX.length));
    if (!bytes || !bytes.length) return null;
    const json = await inflate(bytes, MAX_GALAXY_JSON);
    if (!json) return null;
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json));
    if (!isObj(parsed) || parsed.kind !== 'galaxy') return null;
    await loadPacksOfGalaxy(parsed);
    // Planets were written without their defaults: fill them back before validating.
    if (Array.isArray(parsed.orbits))
      parsed.orbits = parsed.orbits.map((o) => {
        if (!isObj(o) || !isObj(o.planet)) return o;
        const seed = typeof o.planet.seed === 'number' ? o.planet.seed : 1;
        return { ...o, planet: fillDefaults(o.planet, defaultPlanet(seed)) };
      });
    return validateGalaxy(parsed);
  } catch {
    return null;
  }
}

// --- orbits ------------------------------------------------------------------------------------

/** Turns per minute of an orbit: Kepler (T² ∝ r³, a planet at r = 6 turns once a minute) or free. */
export function orbitSpeed(g: Pick<GalaxyRecipe, 'speed'>, o: GalaxyOrbit): number {
  if (g.speed === 'free') return o.speed * o.dir;
  const k = Math.sqrt(6 / o.r);
  return k * k * k * o.dir;
}

/**
 * Where a planet is at time `t` (seconds), in galaxy units: the orbit lies in the XZ plane,
 * tilted about the X axis by `tilt`. Exact maths, so every browser places planets alike.
 */
export function orbitPosition(
  g: Pick<GalaxyRecipe, 'speed'>,
  o: GalaxyOrbit,
  t: number,
  out: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  const a = (o.phase + (orbitSpeed(g, o) * t) / 60) * Math.PI * 2;
  const x = dcos(a) * o.r;
  const z0 = dsin(a) * o.r;
  const ti = o.tilt * Math.PI * 2;
  out[0] = x;
  out[1] = -z0 * dsin(ti);
  out[2] = z0 * dcos(ti);
  return out;
}

// --- mixing a galaxy ---------------------------------------------------------------------------

/** Input of `mixGalaxy()`: a seed, the planets and optional name, maker, centre, dust and speed rule. */
export interface MixGalaxyInput {
  seed: number;
  planets: readonly PlanetRecipe[];
  name?: string;
  by?: string;
  center?: Partial<GalaxyCenter>;
  dust?: Partial<GalaxyRecipe['dust']>;
  speed?: 'kepler' | 'free';
}

/**
 * Puts planets on orbits from the seed: radii grow outward with a little jitter, phases spread
 * round so neighbours never start side by side, small tilts. The centre and dust come from the
 * seed unless given.
 */
export function mixGalaxy(input: MixGalaxyInput): GalaxyRecipe {
  const seed = input.seed >>> 0;
  const rng = makeRng(subSeed(seed, 'galaxy'));
  const look = makeRng(subSeed(seed, 'galaxy-look'));
  const colors: Hex[] = [
    '#ffcf70',
    '#ffe9b0',
    '#ff9f6b',
    '#9fc3ff',
    '#d6a8ff',
    '#8ff0d0',
    '#ffd27a',
    '#ff7aa8',
  ];
  const center: GalaxyCenter = {
    core: look.pick(GALAXY_CORES),
    crown: look.pick(GALAXY_CROWNS),
    surround: look.pick(GALAXY_SURROUNDS),
    color: look.pick(colors),
    accent: look.pick(colors),
    ...input.center,
  };
  const dust = { shape: look.pick(DUST_SHAPES.slice(1)), tint: look.pick(colors), ...input.dust };
  const n = Math.min(GALAXY_LIMITS.orbits, input.planets.length);
  const orbits: GalaxyOrbit[] = [];
  // Spacing shrinks a little for big galaxies so 100 planets still fit inside rMax.
  const step = Math.max(0.62, Math.min(2.4, (GALAXY_LIMITS.rMax - 8) / Math.max(1, n)));
  let r = 5 + rng.float(0, 1);
  const golden = 0.381966;
  for (let i = 0; i < n; i++) {
    orbits.push({
      r: Math.round(Math.min(GALAXY_LIMITS.rMax, r) * 100) / 100,
      phase: Math.round(((i * golden + rng.float(0, 0.08)) % 1) * 1000) / 1000,
      tilt: Math.round(rng.float(-0.02, 0.02) * 1000) / 1000,
      dir: 1,
      speed: 0.25,
      planet: validatePlanet(input.planets[i]).recipe,
    });
    r += step * (0.85 + rng.float(0, 0.3));
  }
  return validateGalaxy({
    v: 1,
    kind: 'galaxy',
    seed,
    name: input.name ?? '',
    by: input.by ?? '',
    born: null,
    center,
    dust,
    speed: input.speed ?? 'kepler',
    orbits,
  }).galaxy;
}

// --- derived facts (for the galaxy card) -------------------------------------------------------

/** Facts for the galaxy card: catalogue number, planet count, farthest orbit, longest year. */
export interface GalaxyFacts {
  catalog: string;
  planets: number;
  /** Farthest orbit radius (galaxy units) and the longest year (minutes for one turn). */
  farthest: number;
  longestYear: number;
  names: string[];
}

/** Catalogue number "GX · 7K2M-QX4D": covers centre, dust, orbits and every planet, not names. */
export function galaxyCatalog(g: GalaxyRecipe, prefix = 'GX'): string {
  const p = /^[A-Z]{1,4}$/.test(prefix) ? prefix : 'GX';
  const body = JSON.stringify({
    c: g.center,
    d: g.dust,
    s: g.speed,
    ...(g.family ? { f: 1 } : {}),
    o: g.orbits.map((o) => [
      o.r,
      o.phase,
      o.tilt,
      o.dir,
      o.speed,
      compactJson({ ...o.planet, name: '', by: '' }),
    ]),
  });
  const text = `${body}|${g.born ?? ''}|${g.seed}`;
  let a = hash32(text);
  let b = mix32(hash32(`planedaro-galaxy:${text}`) ^ a);
  let out = '';
  for (let i = 0; i < 8; i++) {
    const src = i < 4 ? a : b;
    out += CATALOG_ALPHABET[src & 31];
    if (i < 4) a = Math.floor(a / 32);
    else b = Math.floor(b / 32);
    if (i === 3) out += '-';
  }
  return `${p} · ${out}`;
}

/** Works out the galaxy card facts of a galaxy. */
export function galaxyFacts(g: GalaxyRecipe, prefix?: string): GalaxyFacts {
  let farthest = 0;
  let longest = 0;
  for (const o of g.orbits) {
    farthest = Math.max(farthest, o.r);
    const s = Math.abs(orbitSpeed(g, o));
    if (s > 0) longest = Math.max(longest, 1 / s);
  }
  return {
    catalog: galaxyCatalog(g, prefix),
    planets: g.orbits.length,
    farthest,
    longestYear: Math.round(longest * 10) / 10,
    names: g.orbits.map((o) => o.planet.name),
  };
}
