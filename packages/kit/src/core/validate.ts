/**
 * Recipe validator. Takes anything (parsed JSON from a link, a file, a community repo) and
 * returns a safe, complete recipe plus a list of warnings. It never throws.
 *
 * What it does:
 *  - fills missing fields from defaults, clamps every number, rounds to a fixed grid,
 *  - replaces unknown ids with defaults (cards) or drops the item (nodes, motions),
 *  - cleans names (invisible and bidi characters, combining-mark stacks, length),
 *  - checks the node tree: unique ids, one parent per child, no cycles, valid references,
 *    at most `LIMITS.stackDepth` levels of slots,
 *  - caps the objects standing in one surface cell (`LIMITS.cellCap`), so no recipe can pile
 *    hundreds of objects onto one spot,
 *  - checks connectors: both ends exist, stand on the surface, differ, one connector per pair,
 *    at most `LIMITS.linksPerNode` per node,
 *  - counts nodes that move or take part in the poke show against `LIMITS.movingNodes`,
 *  - checks the event (K15): a known id, else dropped with a warning,
 *  - checks accessories (K14): known kinds, each once, no two in the same place, at most
 *    `LIMITS.accessories`,
 *  - checks paths (K12c): known kind, points on the grid, at most `LIMITS.pointsPerPath` per
 *    path and `LIMITS.pathPoints` in all, ends tied only to objects standing on the surface,
 *  - enforces size limits so a hostile recipe cannot freeze the page,
 *  - keeps unknown top-level fields in `extra` (size-limited) for forward compatibility.
 */
import { accessoryPlaces, isCreatureFamily } from './catalog';
import { LIMITS, RECIPE_VERSION, defaultPlanet } from './recipe';
import type {
  Accessory,
  Hex,
  Moon,
  ParamValue,
  PlanetForm,
  PlanetNode,
  PlanetPath,
  PlanetRecipe,
  Ring,
  ShowCue,
  Sketch,
  Terrain,
} from './recipe';
import { ID_PATTERN, isKnown, type IdListName } from './registry';
import { compareVersions, loadedPack, packsIn, readPackRefs } from './packs';
import { migrate } from './migrate';
import { cellAt } from './cells';

/** Result of `validatePlanet()`: a safe recipe and notes about what was changed. */
export interface ValidationResult {
  recipe: PlanetRecipe;
  /** Human-readable notes about what was changed. Empty for a clean recipe. */
  warnings: string[];
}

type Obj = Record<string, unknown>;
/** Short, safe text for warnings. */
const brief = (x: unknown): string =>
  (typeof x === 'string' ? x : (JSON.stringify(x) ?? typeof x)).slice(0, 32);
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const KNOWN_TOP = new Set([
  'v',
  'kind',
  'seed',
  'name',
  'by',
  'born',
  'from',
  'mix',
  'palette',
  'body',
  'atmosphere',
  'rings',
  'moons',
  'nodes',
  'sketches',
  'show',
  'paths',
  'event',
  'parents',
  'parentIds',
  'accessories',
  'form',
  'terrain',
  'packs',
  'extra',
]);

const HEX = /^#[0-9a-f]{6}$/;
const BORN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
/** Catalogue numbers like "PL · 7K2M-QX4D" (prefix is configurable, 1–4 letters). */
export const CATALOG_PATTERN = /^[A-Z]{1,4} · [0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
/** A parent's catalogue number without its prefix, or nothing (see `PlanetRecipe.parentIds`). */
const PARENT_ID = /^(?:[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4})?$/;
const NODE_ID = /^[a-z0-9]{1,8}$/;
const ACTION = /^[a-z][a-z-]{0,23}$/;
const SLOT = /^[a-z][a-z0-9-]{0,15}$/;
const PARAM_KEY = /^[a-z][a-zA-Z0-9]{0,23}$/;

/** Rounds to a fixed grid so tiny float differences never change a planet or its code. */
export const quant = (x: number, step = 0.01) => Math.round(x / step) * step;

const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

function num(x: unknown, min: number, max: number, fallback: number, step = 0.01): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) return fallback;
  const q = quant(Math.min(max, Math.max(min, x)), step);
  // Avoid -0 and float noise like 0.30000000000000004 in the output. (Math.round instead of
  // toFixed: same result for values already on the grid, and about 10x cheaper.)
  return Math.round(q * 1e6) / 1e6 + 0;
}

function hex(x: unknown): Hex | null {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  if (HEX.test(s)) return s as Hex;
  if (/^#[0-9a-f]{3}$/.test(s))
    return ('#' +
      s
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('')) as Hex;
  return null;
}

/** A finite number clamped to [min, max] and rounded to `step`, else `fallback` (validator rules). */
export const clampNumber = num;
/** "#rrggbb" (or "#rgb", widened) in lower case, else null. */
export const cleanHex = hex;

// Invisible, bidi-control and other format characters that can spoof or break text.
const INVISIBLE =
  // Matching control and combining format characters is the point here.
  // oxlint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]/g;

/**
 * Cleans a user-typed name: removes invisible and bidi characters, limits combining marks
 * (no "zalgo" text), collapses spaces and cuts to `max` characters (by code point).
 */
export function cleanName(x: unknown, max: number = LIMITS.nameMax): string {
  if (typeof x !== 'string') return '';
  let s = x.slice(0, 400).normalize('NFD').replace(INVISIBLE, '');
  s = s.replace(/(\p{M}{2})\p{M}+/gu, '$1').normalize('NFC');
  s = s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('').trim();
}

function validBorn(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const m = BORN.exec(x);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (y < 1900 || y > 2999 || mo < 1 || mo > 12 || h > 23 || mi > 59) return null;
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d >= 1 && d <= dim ? x : null;
}

function cleanExtra(x: unknown, depth = 0, budget = { n: 200 }): unknown {
  if (depth > 4 || budget.n-- <= 0) return undefined;
  if (x === null || typeof x === 'boolean') return x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : undefined;
  if (typeof x === 'string') return x.slice(0, 200);
  if (Array.isArray(x)) {
    return x
      .slice(0, 32)
      .map((v) => cleanExtra(v, depth + 1, budget))
      .filter((v) => v !== undefined);
  }
  if (isObj(x)) {
    const o: Obj = {};
    let n = 0;
    for (const k of Object.keys(x)) {
      if (FORBIDDEN_KEYS.has(k) || n++ >= 32) continue;
      const v = cleanExtra(x[k], depth + 1, budget);
      if (v !== undefined) o[k.slice(0, 32)] = v;
    }
    return o;
  }
  return undefined;
}

/** Validates an untrusted recipe. Never throws. */
export function validatePlanet(input: unknown): ValidationResult {
  const warnings: string[] = [];
  const warn = (w: string) => {
    if (warnings.length < 50) warnings.push(w);
  };
  try {
    return { recipe: validateInner(input, warn), warnings };
  } catch (err) {
    // Defensive: a bug here must not break the page. Fall back to a default planet.
    warn(`validator error, using default: ${String(err).slice(0, 120)}`);
    return { recipe: defaultPlanet(), warnings };
  }
}

function validateInner(input: unknown, warn: (w: string) => void): PlanetRecipe {
  const raw0 = isObj(input) ? input : {};
  if (!isObj(input)) warn('recipe is not an object');
  const raw = migrate(raw0, warn);

  const seed =
    typeof raw.seed === 'number' && Number.isInteger(raw.seed) && raw.seed >= 0 && raw.seed <= 0xffffffff
      ? raw.seed
      : 1;
  if (raw.seed !== undefined && seed !== raw.seed) warn('seed was invalid');
  const d = defaultPlanet(seed);

  // Wrong-typed fields are still replaced by safe values, but no longer silently (K6): the
  // warning says which field was wrong. Out-of-range numbers are clamped without a warning.
  const typeWarn = (label: string, x: unknown, ok: boolean) => {
    if (x !== undefined && !ok) warn(`${label} has the wrong type (${brief(x)}), default used`);
  };
  const numW = (label: string, x: unknown, min: number, max: number, fallback: number, step = 0.01) => {
    typeWarn(label, x, isNum(x));
    return num(x, min, max, fallback, step);
  };
  const hexW = (label: string, x: unknown, nullable = false): Hex | null => {
    const h = hex(x);
    if (x !== undefined && h === null && !(nullable && x === null))
      warn(`${label} is not a colour (${brief(x)})`);
    return h;
  };
  typeWarn('mix', raw.mix, isObj(raw.mix));
  typeWarn('palette', raw.palette, isObj(raw.palette));
  typeWarn('body', raw.body, isObj(raw.body));
  typeWarn('atmosphere', raw.atmosphere, isObj(raw.atmosphere));
  typeWarn('sketches', raw.sketches, isObj(raw.sketches));
  typeWarn('extra', raw.extra, isObj(raw.extra));
  for (const k of ['rings', 'moons', 'nodes', 'show'] as const) typeWarn(k, raw[k], Array.isArray(raw[k]));
  for (const k of ['name', 'by'] as const) typeWarn(k, raw[k], typeof raw[k] === 'string');
  if (raw.born !== undefined && raw.born !== null && validBorn(raw.born) === null)
    warn('born is not a valid date, removed');
  if (
    raw.from !== undefined &&
    raw.from !== null &&
    !(typeof raw.from === 'string' && CATALOG_PATTERN.test(raw.from))
  )
    warn('from is not a catalogue number, removed');

  const pickId = (list: IdListName, x: unknown, fallback: string, label: string): string => {
    if (x === undefined) return fallback;
    if (isKnown(list, x)) return x;
    warn(`unknown ${label} "${brief(x)}"`);
    return fallback;
  };

  // --- mixer cards
  const m = isObj(raw.mix) ? raw.mix : {};
  const mix = {
    topic: pickId('topics', m.topic, d.mix.topic, 'topic'),
    style: pickId('styles', m.style, d.mix.style, 'style'),
    dweller: pickId('dwellers', m.dweller, d.mix.dweller, 'dweller'),
    action: pickId('actions', m.action, d.mix.action, 'action'),
    mood: pickId('moods', m.mood, d.mix.mood, 'mood'),
    climate: pickId('climates', m.climate, d.mix.climate, 'climate'),
    secret: pickId('secrets', m.secret, d.mix.secret, 'secret'),
    tempo: numW('mix.tempo', m.tempo, 0, 1, d.mix.tempo),
  };

  // --- palette
  const p = isObj(raw.palette) ? raw.palette : {};
  const palette = {
    main: hexW('palette.main', p.main) ?? d.palette.main,
    accent: hexW('palette.accent', p.accent) ?? d.palette.accent,
    extra: (Array.isArray(p.extra) ? p.extra : [])
      .map(hex)
      .filter((c): c is Hex => c !== null)
      .slice(0, LIMITS.extraColors),
  };

  // --- body and atmosphere
  const b = isObj(raw.body) ? raw.body : {};
  const body = {
    material: pickId('bodyMaterials', b.material, d.body.material, 'body material'),
    size: pickId('sizes', b.size, d.body.size, 'size'),
    wear: numW('body.wear', b.wear, 0, 1, d.body.wear),
  };
  const a = isObj(raw.atmosphere) ? raw.atmosphere : {};
  const atmosphere: PlanetRecipe['atmosphere'] = {
    glow: numW('atmosphere.glow', a.glow, 0, 1, d.atmosphere.glow),
    clouds: numW('atmosphere.clouds', a.clouds, 0, 1, d.atmosphere.clouds),
    tint: hexW('atmosphere.tint', a.tint, true),
  };
  // K14b: polar lights, absent when none.
  const aurora = num(a.aurora, 0, 1, 0);
  if (aurora > 0) atmosphere.aurora = aurora;

  // --- rings and moons
  const rings: Ring[] = [];
  for (const r of Array.isArray(raw.rings) ? raw.rings.slice(0, 16) : []) {
    if (!isObj(r) || rings.length >= LIMITS.rings) continue;
    const inner = num(r.inner, 1.1, 3.4, 1.4);
    const outer = num(r.outer, inner + 0.05, 3.6, Math.min(3.6, inner + 0.5));
    rings.push({
      inner,
      outer,
      tilt: num(r.tilt, -0.25, 0.25, 0),
      style: pickId('ringStyles', r.style, 'flat', 'ring style'),
      color: hex(r.color),
    });
  }
  if (Array.isArray(raw.rings) && raw.rings.length > LIMITS.rings) warn(`only ${LIMITS.rings} rings kept`);

  const moons: Moon[] = [];
  for (const mo of Array.isArray(raw.moons) ? raw.moons.slice(0, 16) : []) {
    if (!isObj(mo) || moons.length >= LIMITS.moons) continue;
    moons.push({
      kind: pickId('moonKinds', mo.kind, 'rock', 'moon kind'),
      size: num(mo.size, 0.05, 0.4, 0.15),
      dist: num(mo.dist, 1.5, 6, 2.2),
      speed: num(mo.speed, -4, 4, 1),
    });
  }
  if (Array.isArray(raw.moons) && raw.moons.length > LIMITS.moons) warn(`only ${LIMITS.moons} moons kept`);

  // --- sketches (before nodes, so nodes can check references)
  const sketches: Record<string, Sketch> = {};
  if (isObj(raw.sketches)) {
    for (const key of Object.keys(raw.sketches).slice(0, 64)) {
      if (Object.keys(sketches).length >= LIMITS.sketches) {
        warn(`only ${LIMITS.sketches} sketches kept`);
        break;
      }
      if (!NODE_ID.test(key) || FORBIDDEN_KEYS.has(key)) continue;
      const s = validSketch(raw.sketches[key]);
      if (s) sketches[key] = s;
      else warn(`sketch "${key}" dropped`);
    }
  }

  // --- nodes
  const nodes = validNodes(raw.nodes, sketches, warn);

  // --- show. Nodes in the show move during it, so they share the moving-node limit.
  const nodeIds = new Set(nodes.map((n) => n.id));
  const animated = new Set(nodes.filter((n) => n.motion.length).map((n) => n.id));
  const show: ShowCue[] = [];
  for (const c of Array.isArray(raw.show) ? raw.show.slice(0, 200) : []) {
    if (show.length >= LIMITS.showCues) break;
    if (!isObj(c) || typeof c.node !== 'string' || !nodeIds.has(c.node)) continue;
    if (typeof c.do !== 'string' || !ACTION.test(c.do)) continue;
    if (!animated.has(c.node)) {
      if (animated.size >= LIMITS.movingNodes) {
        warn(`show cue for "${c.node}" dropped: too many moving nodes`);
        continue;
      }
      animated.add(c.node);
    }
    show.push({ t: num(c.t, 0, LIMITS.showSeconds, 0, 0.05), node: c.node, do: c.do });
  }
  show.sort((x, y) => x.t - y.t);

  // --- paths (K12c). Absent when there are none, so older recipes come out unchanged.
  typeWarn('paths', raw.paths, Array.isArray(raw.paths));
  const paths = validPaths(raw.paths, nodes, warn);

  // --- event (K15). Absent when there is none, so older recipes come out unchanged.
  let event: string | undefined;
  if (raw.event !== undefined && raw.event !== null && raw.event !== '') {
    if (isKnown('events', raw.event)) event = raw.event;
    else warn(`unknown event "${brief(raw.event)}" dropped`);
  }

  // --- parents (K16). Absent unless the planet was crossed from two others.
  let parents: [string, string] | undefined;
  if (raw.parents !== undefined && raw.parents !== null) {
    const p = Array.isArray(raw.parents) ? raw.parents.map((x) => cleanName(x)) : [];
    if (p.length === 2 && p[0] && p[1]) parents = [p[0], p[1]];
    else warn('parents dropped: two names expected');
  }
  let parentIds: [string, string] | undefined;
  if (raw.parentIds !== undefined && raw.parentIds !== null) {
    const [x, y, ...rest] = Array.isArray(raw.parentIds) ? (raw.parentIds as unknown[]) : [];
    const ok = (v: unknown): v is string => typeof v === 'string' && PARENT_ID.test(v);
    if (parents && ok(x) && ok(y) && !rest.length && (x || y)) parentIds = [x, y];
    else warn('parentIds dropped: two catalogue numbers of named parents expected');
  }

  // --- accessories (K14). Absent when there are none, so older recipes come out unchanged.
  typeWarn('accessories', raw.accessories, Array.isArray(raw.accessories));
  const accessories = validAccessories(raw.accessories, warn);

  // --- form and terrain (0.4). Absent for a plain ball and smooth ground, as in older recipes.
  let form: PlanetForm | undefined;
  typeWarn('form', raw.form, isObj(raw.form));
  if (isObj(raw.form)) {
    const amount = num(raw.form.amount, 0, 1, 0.6);
    if (!isKnown('forms', raw.form.kind)) warn(`unknown form "${brief(raw.form.kind)}" dropped`);
    else if (amount > 0) form = { kind: raw.form.kind, amount };
  }
  let terrain: Terrain | undefined;
  typeWarn('terrain', raw.terrain, isObj(raw.terrain));
  if (isObj(raw.terrain)) {
    if (!isKnown('terrains', raw.terrain.kind)) warn(`unknown terrain "${brief(raw.terrain.kind)}" dropped`);
    else
      terrain = {
        kind: raw.terrain.kind,
        height: num(raw.terrain.height, 0.05, 1, 0.6),
        sea: num(raw.terrain.sea, 0, LIMITS.seaMax, 0),
      };
  }

  // --- packs (K13): worked out from what is really used, so the field is never wrong. Absent for a
  // planet of built-in things. A pack that is named but not loaded has lost its objects above.
  typeWarn('packs', raw.packs, Array.isArray(raw.packs));
  const packs = packsIn({ mix, body, nodes, accessories });
  for (const want of readPackRefs(raw.packs)) {
    const have = loadedPack(want.id);
    if (!have) warn(`pack "${want.id}" is not loaded: what it brings was left out`);
    else if (compareVersions(have.version, want.version) < 0)
      warn(`made with pack "${want.id}" ${want.version}, this page has ${have.version}`);
  }

  // --- extra: explicit extra + unknown top-level fields (forward compatibility)
  const extraIn: Obj = isObj(raw.extra) ? { ...raw.extra } : {};
  for (const k of Object.keys(raw)) if (!KNOWN_TOP.has(k) && !FORBIDDEN_KEYS.has(k)) extraIn[k] = raw[k];
  const extra = (cleanExtra(extraIn) as Obj | undefined) ?? {};

  const from = typeof raw.from === 'string' && CATALOG_PATTERN.test(raw.from) ? raw.from : null;
  return {
    v: RECIPE_VERSION,
    kind: 'planet',
    seed,
    name: cleanName(raw.name),
    by: cleanName(raw.by, LIMITS.byMax),
    born: validBorn(raw.born),
    from,
    mix,
    palette,
    body,
    atmosphere,
    rings,
    moons,
    nodes,
    sketches,
    show,
    ...(paths.length ? { paths } : {}),
    ...(event ? { event } : {}),
    ...(parents ? { parents } : {}),
    ...(parentIds ? { parentIds } : {}),
    ...(accessories.length ? { accessories } : {}),
    ...(form ? { form } : {}),
    ...(terrain ? { terrain } : {}),
    ...(packs.length ? { packs } : {}),
    extra,
  };
}

const PATH_ID = /^w[0-9]{1,4}$/;
/** Width a path of each built-in kind gets when its recipe gives none. */
export const PATH_WIDTH: Record<string, number> = { road: 0.018, trail: 0.011, river: 0.02 };

function validPaths(input: unknown, nodes: readonly PlanetNode[], warn: (w: string) => void): PlanetPath[] {
  if (!Array.isArray(input)) return [];
  if (input.length > LIMITS.paths) warn(`only ${LIMITS.paths} paths kept`);
  const standing = new Set(nodes.filter((n) => n.at && !n.link).map((n) => n.id));
  const out: PlanetPath[] = [];
  const seen = new Set<string>();
  let total = 0;
  let cut = false;
  for (const x of input.slice(0, 64)) {
    if (out.length >= LIMITS.paths) break;
    if (!isObj(x)) {
      warn('path that is not an object dropped');
      continue;
    }
    const id = typeof x.id === 'string' && PATH_ID.test(x.id) && !seen.has(x.id) ? x.id : null;
    if (!id) {
      warn(`path "${brief(x.id)}" dropped: bad or repeated id`);
      continue;
    }
    if (!isKnown('pathKinds', x.kind)) {
      warn(`path ${id} dropped: unknown kind "${brief(x.kind)}"`);
      continue;
    }
    const pts: [number, number][] = [];
    const room = Math.min(LIMITS.pointsPerPath, LIMITS.pathPoints - total);
    const rawPts = Array.isArray(x.pts) ? x.pts : [];
    if (rawPts.length > LIMITS.pointsPerPath) warn(`path ${id}: only ${LIMITS.pointsPerPath} points kept`);
    for (const p of rawPts.slice(0, LIMITS.pointsPerPath * 4)) {
      if (pts.length >= room) {
        if (room < LIMITS.pointsPerPath) cut = true;
        break;
      }
      if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) continue;
      const lon = num((((p[0] as number) % 1) + 1) % 1, 0, 1, 0, 0.0005);
      const at: [number, number] = [lon === 1 ? 0 : lon, num(p[1], 0, 1, 0.5, 0.0005)];
      const last = pts[pts.length - 1];
      if (last && last[0] === at[0] && last[1] === at[1]) continue;
      pts.push(at);
    }
    if (pts.length < 2) {
      warn(`path ${id} dropped: it needs two points`);
      continue;
    }
    total += pts.length;
    seen.add(id);
    const path: PlanetPath = {
      id,
      kind: x.kind,
      pts,
      width: num(x.width, LIMITS.pathWidthMin, LIMITS.pathWidthMax, PATH_WIDTH[x.kind] ?? 0.012, 0.001),
      color: hex(x.color),
    };
    if (Array.isArray(x.ends)) {
      const end = (e: unknown): string | null => {
        if (e === null || e === undefined) return null;
        if (typeof e === 'string' && standing.has(e)) return e;
        warn(`path ${id}: end "${brief(e)}" is not an object on the surface, untied`);
        return null;
      };
      const ends: [string | null, string | null] = [end(x.ends[0]), end(x.ends[1])];
      if (ends[0] !== null || ends[1] !== null) path.ends = ends;
    }
    if (x.kept === true) path.kept = true;
    out.push(path);
  }
  if (cut) warn(`paths: at most ${LIMITS.pathPoints} points in all`);
  return out;
}

function validSketch(x: unknown): Sketch | null {
  if (!isObj(x) || !Array.isArray(x.strokes)) return null;
  const strokes: number[][] = [];
  const colors: (Hex | null)[] = [];
  const widths: number[] = [];
  let points = 0;
  const rawColors = Array.isArray(x.colors) ? x.colors : [];
  const rawWidths = Array.isArray(x.widths) ? x.widths : [];
  for (let i = 0; i < Math.min(x.strokes.length, LIMITS.strokesPerSketch); i++) {
    const s = x.strokes[i];
    if (!Array.isArray(s)) continue;
    const pts: number[] = [];
    for (let j = 0; j + 1 < s.length && points < LIMITS.pointsPerSketch; j += 2) {
      const px = s[j];
      const py = s[j + 1];
      if (typeof px !== 'number' || typeof py !== 'number' || !Number.isFinite(px) || !Number.isFinite(py))
        continue;
      pts.push(Math.round(Math.min(1000, Math.max(0, px))), Math.round(Math.min(1000, Math.max(0, py))));
      points++;
    }
    if (pts.length < 4) continue; // a stroke needs at least two points
    strokes.push(pts);
    colors.push(hex(rawColors[i]));
    widths.push(num(rawWidths[i], 1, 60, 6, 1));
  }
  if (!strokes.length) return null;
  return { strokes, colors, widths, sym: isKnown('symmetry', x.sym) ? x.sym : 'none' };
}

function validParams(x: unknown): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  if (!isObj(x)) return out;
  let n = 0;
  for (const k of Object.keys(x)) {
    if (n >= LIMITS.paramsPerNode) break;
    if (!PARAM_KEY.test(k)) continue;
    const v = x[k];
    if (typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = num(v, -1e4, 1e4, 0, 0.001);
    else if (typeof v === 'string' && ID_PATTERN.test(v)) out[k] = v;
    else continue;
    n++;
  }
  return out;
}

function validNodes(
  input: unknown,
  sketches: Record<string, Sketch>,
  warn: (w: string) => void,
): PlanetNode[] {
  if (!Array.isArray(input)) return [];
  if (input.length > LIMITS.nodes) warn(`only ${LIMITS.nodes} nodes kept`);
  const out: PlanetNode[] = [];
  const seen = new Set<string>();
  let moving = 0;
  let creatures = 0;

  for (const x of input.slice(0, LIMITS.nodes)) {
    if (!isObj(x) || typeof x.id !== 'string' || !NODE_ID.test(x.id) || seen.has(x.id)) {
      warn('node with missing or duplicate id dropped');
      continue;
    }
    const isFamily = typeof x.family === 'string';
    const isSketch = typeof x.sketch === 'string';
    if (isFamily === isSketch) {
      warn(`node "${x.id}" needs exactly one of family or sketch`);
      continue;
    }
    if (isFamily && !isKnown('families', x.family)) {
      warn(`node "${x.id}": unknown family "${brief(x.family)}", dropped`);
      continue;
    }
    if (isSketch && !(typeof x.sketch === 'string' && Object.hasOwn(sketches, x.sketch))) {
      warn(`node "${x.id}": missing sketch, dropped`);
      continue;
    }
    // Creatures are posed every frame (K7): a recipe cannot fill a planet with hundreds of them.
    if (isFamily && isCreatureFamily(x.family as string)) {
      if (creatures >= LIMITS.creatures) {
        warn(`node "${x.id}": more than ${LIMITS.creatures} creatures, dropped`);
        continue;
      }
      creatures++;
    }
    seen.add(x.id);

    const colors: Record<string, Hex> = {};
    if (isObj(x.colors)) {
      for (const k of Object.keys(x.colors)) {
        if (Object.keys(colors).length >= LIMITS.colorsPerNode) break;
        const c = hex(x.colors[k]);
        if (SLOT.test(k) && c) colors[k] = c;
      }
    }
    let motion = (Array.isArray(x.motion) ? x.motion : [])
      .filter((mo): mo is string => isKnown('motions', mo))
      .filter((mo, i, arr) => arr.indexOf(mo) === i)
      .slice(0, LIMITS.motionsPerNode);
    if (motion.length && moving >= LIMITS.movingNodes) {
      warn(`node "${x.id}": too many moving nodes, motion removed`);
      motion = [];
    }
    if (motion.length) moving++;

    const slots: Record<string, string[]> = {};
    if (isObj(x.slots)) {
      for (const k of Object.keys(x.slots).slice(0, LIMITS.slotsPerNode)) {
        const list = x.slots[k];
        if (!SLOT.test(k) || !Array.isArray(list)) continue;
        const kids = list.filter((c): c is string => typeof c === 'string' && NODE_ID.test(c));
        if (kids.length) slots[k] = kids.slice(0, LIMITS.childrenPerSlot);
      }
    }

    const node: PlanetNode = {
      id: x.id,
      params: validParams(x.params),
      rot: num(x.rot, 0, 1, 0),
      scale: num(x.scale, LIMITS.scaleMin, LIMITS.scaleMax, 1),
      colors,
      motion,
      slots,
    };
    if (isFamily) node.family = x.family as string;
    else {
      node.sketch = x.sketch as string;
      node.convert = isKnown('conversions', x.convert) ? x.convert : 'extrude';
      node.tidy = num(x.tidy, 0, 1, 0.5);
      if (typeof x.class === 'string' && ID_PATTERN.test(x.class)) node.class = x.class;
    }
    if (Array.isArray(x.at) && x.at.length === 2) {
      node.at = [num(x.at[0], 0, 1, 0, 0.0005), num(x.at[1], 0, 1, 0.5, 0.0005)];
    }
    if (isKnown('bodyMaterials', x.material)) node.material = x.material;
    if (x.kept === true) node.kept = true;
    if (
      Array.isArray(x.link) &&
      x.link.length === 2 &&
      x.link.every((e) => typeof e === 'string' && NODE_ID.test(e))
    ) {
      node.link = [x.link[0] as string, x.link[1] as string];
      // A connector holds nothing and sits nowhere: its ends decide where it goes.
      node.slots = {};
      delete node.at;
    }
    out.push(node);
  }

  // Tree checks: references exist, one parent per child, no cycles.
  const byId = new Map(out.map((n) => [n.id, n]));
  const parentOf = new Map<string, string>();
  for (const n of out) {
    for (const key of Object.keys(n.slots)) {
      n.slots[key] = (n.slots[key] ?? []).filter((c) => {
        if (c === n.id || !byId.has(c) || byId.get(c)!.link) return false;
        if (parentOf.has(c)) {
          warn(`node "${c}" had two parents; extra link removed`);
          return false;
        }
        parentOf.set(c, n.id);
        return true;
      });
      if (!n.slots[key]?.length) delete n.slots[key];
    }
  }
  // Break cycles: walk up from each node; if we come back to it, cut the link into it.
  for (const n of out) {
    const path = new Set<string>([n.id]);
    let cur = parentOf.get(n.id);
    while (cur !== undefined) {
      // A loop above this node that does not include it is cut when its own members come up.
      if (cur !== n.id && path.has(cur)) break;
      if (cur === n.id) {
        const parent = byId.get(parentOf.get(n.id)!);
        if (parent) {
          for (const key of Object.keys(parent.slots)) {
            parent.slots[key] = (parent.slots[key] ?? []).filter((c) => c !== n.id);
            if (!parent.slots[key]?.length) delete parent.slots[key];
          }
        }
        parentOf.delete(n.id);
        warn(`cycle at node "${n.id}" broken`);
        break;
      }
      path.add(cur);
      cur = parentOf.get(cur);
    }
  }
  // Removing a node takes everything in its slots with it.
  const dropped = new Set<string>();
  const drop = (id: string) => {
    if (dropped.has(id)) return;
    dropped.add(id);
    const n = byId.get(id);
    if (!n) return;
    for (const key of Object.keys(n.slots)) for (const c of n.slots[key] ?? []) drop(c);
  };

  // Stack depth: count slot levels above each node.
  for (const n of out) {
    let depth = 0;
    for (let cur = parentOf.get(n.id); cur !== undefined; cur = parentOf.get(cur)) depth++;
    if (depth > LIMITS.stackDepth) {
      warn(`node "${n.id}" is stacked too deep, dropped`);
      drop(n.id);
    }
  }

  // Children sit in a slot, so they have no surface position. Roots need one (connectors excepted).
  for (const n of out) {
    if (parentOf.has(n.id)) delete n.at;
    else if (!n.link) n.at ??= [0, 0.5];
  }

  // Objects per surface cell, in recipe order: later ones over the cap are dropped.
  const perCell = new Map<number, number>();
  for (const n of out) {
    if (!n.at || dropped.has(n.id)) continue;
    const c = cellAt(n.at);
    const k = (perCell.get(c) ?? 0) + 1;
    if (k > LIMITS.cellCap) {
      warn(`node "${n.id}": too many objects in one place, dropped`);
      drop(n.id);
    } else perCell.set(c, k);
  }

  // Connectors: both ends alive, on the surface, different, not connectors themselves.
  const pairs = new Set<string>();
  const ends = new Map<string, number>();
  for (const n of out) {
    if (!n.link || dropped.has(n.id)) continue;
    const [a, b] = n.link;
    const ok = (id: string) => {
      const e = byId.get(id);
      return e !== undefined && !dropped.has(id) && !e.link && e.at !== undefined && id !== n.id;
    };
    const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (a === b || !ok(a) || !ok(b)) {
      warn(`connector "${n.id}" has a missing end, dropped`);
      drop(n.id);
    } else if (pairs.has(pair)) {
      warn(`connector "${n.id}" repeats a pair, dropped`);
      drop(n.id);
    } else if ((ends.get(a) ?? 0) >= LIMITS.linksPerNode || (ends.get(b) ?? 0) >= LIMITS.linksPerNode) {
      warn(`connector "${n.id}": too many connectors at one end, dropped`);
      drop(n.id);
    } else {
      pairs.add(pair);
      ends.set(a, (ends.get(a) ?? 0) + 1);
      ends.set(b, (ends.get(b) ?? 0) + 1);
    }
  }

  if (!dropped.size) return out;
  const kept = out.filter((n) => !dropped.has(n.id));
  for (const n of kept) {
    for (const key of Object.keys(n.slots)) {
      n.slots[key] = (n.slots[key] ?? []).filter((c) => !dropped.has(c));
      if (!n.slots[key]?.length) delete n.slots[key];
    }
  }
  return kept;
}

/** K14: known kinds, each once, no two sharing a place, at most `LIMITS.accessories`. */
function validAccessories(input: unknown, warn: (m: string) => void): Accessory[] {
  if (!Array.isArray(input)) return [];
  const out: Accessory[] = [];
  const taken = new Set<string>();
  for (const a of input.slice(0, 32)) {
    if (!isObj(a)) continue;
    if (!isKnown('accessories', a.kind)) {
      warn(`unknown accessory "${brief(a.kind)}" dropped`);
      continue;
    }
    const places = accessoryPlaces(a.kind);
    if (out.some((x) => x.kind === a.kind) || places.some((p) => taken.has(p))) {
      warn(`accessory "${a.kind}" dropped: its place is taken`);
      continue;
    }
    if (out.length >= LIMITS.accessories) {
      warn(`only ${LIMITS.accessories} accessories kept`);
      break;
    }
    for (const p of places) taken.add(p);
    out.push({
      kind: a.kind,
      color: a.color === null || a.color === undefined ? null : hex(a.color),
      tilt: num(a.tilt, -LIMITS.accessoryTilt, LIMITS.accessoryTilt, 0, 0.001),
    });
  }
  return out;
}
