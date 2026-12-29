/**
 * The editor: recipe in, recipe out. Every change is one operation; an operation either
 * succeeds and gives a valid recipe, or fails, changes nothing and says why. No three.js, so it
 * runs anywhere and is easy to test; the viewer rebuilds the planet from `editor.recipe`.
 *
 * Rules every operation keeps:
 *  - objects on the surface never overlap (footprints plus a small gap),
 *  - at most `LIMITS.cellCap` objects stand in one surface cell,
 *  - the planet stays within its triangle budget,
 *  - slots hold only small objects that fit, at most `LIMITS.stackDepth` levels deep,
 *  - connectors (pipes) follow their ends; one that would become too long or blocked is
 *    removed and the result says so,
 *  - paths (K12c: roads, trails, rivers) follow the objects their ends are tied to; removing an
 *    object unties them. A path may run over an object and an object may stand on a path (the
 *    result's notes say so: it is the user's choice),
 *  - the validator accepts the result unchanged (checked after every operation).
 *
 * Touched nodes are marked `kept`, so "mix again" leaves them alone.
 */
import { cellAt, cellCenter } from '../core/cells';
import { MOTIONS, accessoryPlaces } from '../core/catalog';
import {
  LIMITS,
  type Hex,
  type ParamValue,
  type PlanetNode,
  type PlanetPath,
  type PlanetRecipe,
  type ShowCue,
} from '../core/recipe';
import { isKnown } from '../core/registry';
import { PATH_WIDTH } from '../core/validate';
import { pathBlockers, resolvePath } from '../mixer/paths';
import { makeRng, subSeed } from '../core/rng';
import { angle, offset, toLonLat, toVec } from '../core/sphere';
import { quant, validatePlanet } from '../core/validate';
import { familySpec, readParams, rollParams } from '../mixer/families';
import { fitInSlot } from '../mixer/slot-table';
import { AT_STEP, GAP, HULL_RADIUS, grid } from '../mixer/mix';
import { showActions } from '../mixer/show';
import {
  cellCount,
  connectorProblem,
  connectorWidth,
  connectorsOf,
  depthOf,
  fitsSlotNode,
  footprintOf,
  heightOf,
  isStanding,
  overlaps,
  parentOf,
  rootOf,
  slotsOf,
  specOf,
  subtree,
  withinBudget,
} from './rules';

/** One edit: add, move, turn, scale, recolour, re-roll, set a parameter or remove a node, or put it into a slot. */
export type EditOp =
  | {
      op: 'add';
      family: string;
      at: [number, number];
      /** Parameters to use; missing ones are rolled from `seed`. */
      params?: Record<string, ParamValue>;
      seed?: number;
      rot?: number;
      scale?: number;
    }
  /**
   * K13: a new object straight into a slot of `parent`: a variant of the family that fits, rolled
   * from `seed`, in `slot` or in the first slot with room for it.
   */
  | { op: 'put'; family: string; parent: string; slot?: string; seed?: number }
  | { op: 'move'; id: string; at: [number, number] }
  | { op: 'rotate'; id: string; rot: number }
  | { op: 'scale'; id: string; scale: number }
  | { op: 'color'; id: string; slot: string; color: Hex | null }
  | { op: 'material'; id: string; material: string | null }
  | { op: 'duplicate'; id: string }
  | { op: 'remove'; id: string }
  /** New parameters for this object only, from a seed (same seed, same result). */
  | { op: 'reroll'; id: string; seed: number }
  | { op: 'motion'; id: string; motion: string[] }
  /** Puts a small object into a slot of another object. */
  | { op: 'slot'; id: string; parent: string; slot: string }
  /** Takes an object out of its slot and stands it on the surface. */
  | { op: 'unslot'; id: string; at: [number, number] }
  /** Lays a connector between two objects: a pipe unless `family` names another (fence, bridge). */
  | { op: 'link'; a: string; b: string; seed?: number; family?: string }
  /**
   * K12c: lays a road, trail or river through `pts` (recipe positions, already tidy: see
   * `tidyStroke`). Ends tied to objects follow them.
   */
  | {
      op: 'path-add';
      kind: string;
      pts: [number, number][];
      width?: number;
      color?: Hex | null;
      ends?: [string | null, string | null];
    }
  /** Changes a path's kind, width or colour. */
  | { op: 'path-set'; id: string; kind?: string; width?: number; color?: Hex | null }
  | { op: 'path-remove'; id: string }
  /** The eraser: removes every piece of a path within `radius` (radians) of `at`; a path cut in the middle becomes two. */
  | { op: 'path-erase'; at: [number, number]; radius: number }
  | { op: 'cue-add'; cue: ShowCue }
  | { op: 'cue-move'; index: number; t: number }
  | { op: 'cue-remove'; index: number }
  /** K15: sets the event the whole planet plays when poked (null or "" for none). */
  | { op: 'event'; event: string | null }
  /** K14: put an accessory on; one already in its place comes off (one undo step). */
  | { op: 'accessory-add'; kind: string; color?: Hex | null; tilt?: number }
  | { op: 'accessory-set'; kind: string; color?: Hex | null; tilt?: number }
  | { op: 'accessory-remove'; kind: string }
  /** K14b: the glow round the planet (its colour, null = the palette's accent; its strength) and polar lights. */
  | { op: 'air'; tint?: Hex | null; glow?: number; aurora?: number }
  /** 0.4: the body's form (null or an amount of 0 = the plain ball). */
  | { op: 'form'; kind: string | null; amount?: number }
  /** 0.4: the land (null = smooth ground); what is left out keeps its value. */
  | { op: 'terrain'; kind: string | null; height?: number; sea?: number }
  /** K14b: one ring's style and colour (null = the palette's). */
  | { op: 'ring'; index: number; style?: string; color?: Hex | null };

/** Why an edit was refused (unknown node, overlap, full cell, slot does not fit, over budget, …). */
export type EditReason =
  | 'unknown-node'
  | 'unknown-family'
  | 'overlap'
  | 'cell-full'
  | 'budget'
  | 'limit'
  | 'not-small'
  | 'slot-full'
  | 'too-big'
  | 'too-deep'
  | 'no-space'
  | 'pipe-too-long'
  | 'pipe-blocked'
  | 'not-allowed'
  | 'too-short'
  | 'invalid';

/** Result of an edit: whether it was applied, and why not. */
export interface EditResult {
  ok: boolean;
  reason?: EditReason;
  /** The node in the way, for `overlap`. */
  with?: string;
  /** The node an `add` or `duplicate` made (or the path a `path-add` laid). */
  id?: string;
  /** Side effects worth telling the user, e.g. "pipe n12 removed: too long". */
  notes: string[];
}

/** Options of `createEditor()`. */
export interface EditorOptions {
  /** Snap surface positions to cell centres ("align"). Default off: positions stay free. */
  snap?: boolean;
  /** Undo steps kept (default 100). */
  history?: number;
}

/** A planet editor: applies one edit at a time, keeps every placement rule, and can undo and redo. */
export interface Editor {
  /** The current recipe (always valid). Do not mutate it; apply operations instead. */
  readonly recipe: PlanetRecipe;
  apply(op: EditOp): EditResult;
  /** Whether a node (or a new one of footprint `r`, with `id` null) could stand at `at`. */
  canPlace(id: string | null, at: [number, number], r?: number): EditResult;
  undo(): boolean;
  redo(): boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  snap: boolean;
  /** Replaces the recipe (e.g. after "mix again"), clearing nothing: it can be undone. */
  replace(recipe: PlanetRecipe): void;
}

const fail = (reason: EditReason, extra: Partial<EditResult> = {}): EditResult => ({
  ok: false,
  reason,
  notes: [],
  ...extra,
});

/** A position on the recipe grid, snapped to its cell centre when asked. */
function placeAt(at: readonly [number, number], snap: boolean): [number, number] {
  const [lon, lat] = snap ? toLonLat(cellCenter(cellAt(at))) : [at[0], at[1]];
  const wrap = ((lon % 1) + 1) % 1;
  return [grid(Math.min(1, Math.max(0, wrap)), AT_STEP), grid(Math.min(1, Math.max(0, lat)), AT_STEP)];
}

function nextId(nodes: readonly PlanetNode[]): string {
  let max = 0;
  for (const n of nodes) {
    const m = /^n(\d+)$/.exec(n.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `n${max + 1}`;
}

const find = (r: PlanetRecipe, id: string) => r.nodes.find((n) => n.id === id);

/** After a move or resize: re-check the connectors of `id`; drop the ones that broke. */
function fixConnectors(r: PlanetRecipe, id: string, notes: string[]): void {
  for (const c of connectorsOf(r.nodes, id)) {
    const problem = connectorProblem(r.nodes, c.link!, connectorWidth(c));
    if (problem) {
      r.nodes = r.nodes.filter((x) => x.id !== c.id);
      r.show = r.show.filter((q) => q.node !== c.id);
      notes.push(`pipe ${c.id} removed: ${problem === 'pipe-too-long' ? 'too long' : 'blocked'}`);
    }
  }
}

/** Marks a node and the surface object it stands on as changed by hand. */
function touch(r: PlanetRecipe, id: string): void {
  const n = find(r, id);
  if (n) n.kept = true;
  const root = find(r, rootOf(r.nodes, id));
  if (root) root.kept = true;
}

/** Checks a surface position for a node (or a new footprint) in recipe `r`. */
function placeCheck(r: PlanetRecipe, id: string | null, at: [number, number], rad?: number): EditResult {
  const n = id ? find(r, id) : undefined;
  if (id && !n) return fail('unknown-node');
  const radius = rad ?? (n ? footprintOf(n) : 0);
  const ignore = new Set(id ? [id] : []);
  const hit = overlaps(r.nodes, toVec(at[0], at[1]), radius, ignore);
  if (hit.length) return fail('overlap', { with: hit[0]!.id });
  if (cellCount(r.nodes, at, ignore) >= LIMITS.cellCap) return fail('cell-full');
  return { ok: true, notes: [] };
}

/** Whether everything in the slots of `id` still fits after its parameters or size changed. */
function slotsFit(r: PlanetRecipe, id: string): boolean {
  const n = find(r, id);
  if (!n) return false;
  const specs = slotsOf(n);
  for (const key of Object.keys(n.slots)) {
    const s = specs.find((x) => x.name === key);
    const kids = n.slots[key] ?? [];
    if (!s || kids.length > s.capacity) return false;
    for (const k of kids) {
      const child = find(r, k);
      if (!child || !fitsSlotNode(child, s)) return false;
    }
  }
  return true;
}

function nextPathId(paths: readonly PlanetPath[]): string {
  let max = 0;
  for (const p of paths) {
    const m = /^w(\d+)$/.exec(p.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `w${max + 1}`;
}

/** Paths tied to objects that are gone (or no longer stand on the surface) come loose. */
function untie(r: PlanetRecipe): void {
  if (!r.paths) return;
  const standing = new Set(r.nodes.filter(isStanding).map((n) => n.id));
  for (const p of r.paths) {
    if (!p.ends) continue;
    const ends = p.ends.map((e) => (e && standing.has(e) ? e : null)) as [string | null, string | null];
    if (ends[0] || ends[1]) p.ends = ends;
    else delete p.ends;
  }
  if (!r.paths.length) delete r.paths;
}

/** Notes for a node standing on a path (allowed, but worth saying). */
function onPathNotes(r: PlanetRecipe, id: string, notes: string[]): void {
  const n = find(r, id);
  if (!n || !isStanding(n)) return;
  for (const p of r.paths ?? []) {
    if (p.ends?.includes(id)) continue;
    if (pathBlockers([n], resolvePath(r.nodes, p), p.width).length)
      notes.push(`${id} stands on path ${p.id}`);
  }
}

/** Starts an editor on a recipe (validated first). Every edit keeps the recipe valid; refused edits change nothing. */
export function createEditor(start: PlanetRecipe, options: EditorOptions = {}): Editor {
  let current = validatePlanet(start).recipe;
  const past: PlanetRecipe[] = [];
  const future: PlanetRecipe[] = [];
  const keep = options.history ?? 100;
  let snap = options.snap ?? false;

  /** Commits a draft if the validator accepts it unchanged. */
  const commit = (draft: PlanetRecipe, result: EditResult): EditResult => {
    untie(draft);
    if (!withinBudget(draft.nodes, draft.paths)) return fail('budget');
    // Nothing may stand in the way of any pipe (the moved or added object included).
    for (const c of draft.nodes) {
      if (!c.link) continue;
      const problem = connectorProblem(draft.nodes, c.link, connectorWidth(c));
      if (problem) return fail(problem, { with: c.id });
    }
    const check = validatePlanet(draft);
    if (check.warnings.length) return fail('invalid', { notes: check.warnings.slice(0, 3) });
    past.push(current);
    if (past.length > keep) past.shift();
    future.length = 0;
    current = check.recipe;
    return result;
  };

  /** A free spot near `from` for a footprint of radius `r`, searching outwards. */
  const freeSpot = (r: PlanetRecipe, from: [number, number], rad: number): [number, number] | null => {
    const c = toVec(from[0], from[1]);
    for (let ring = 1; ring <= 8; ring++) {
      const dist = (ring * (2 * rad + GAP)) / HULL_RADIUS;
      const steps = 6 * ring;
      for (let k = 0; k < steps; k++) {
        const at = placeAt(toLonLat(offset(c, dist, (k / steps) * Math.PI * 2)), snap);
        if (placeCheck(r, null, at, rad).ok) return at;
      }
    }
    return null;
  };

  function run(op: EditOp): EditResult {
    const r = structuredClone(current);
    const notes: string[] = [];
    switch (op.op) {
      case 'add': {
        const spec = familySpec(op.family);
        if (!spec || !isKnown('families', op.family)) return fail('unknown-family');
        if (spec.span) return fail('not-allowed');
        if (r.nodes.length >= LIMITS.nodes) return fail('limit');
        const rolled = rollParams(spec, makeRng(op.seed ?? 1));
        const params = { ...rolled, ...op.params };
        // On the same 0.001 grid the validator stores (a mug of size 0.0035 is built as
        // 0.004), so the checks below see the object that will be built.
        for (const [key, v] of Object.entries(readParams(spec, params)))
          params[key] = typeof v === 'number' ? Math.round(quant(v, 0.001) * 1e6) / 1e6 + 0 : v;
        const p = readParams(spec, params);
        const scale = grid(Math.min(LIMITS.scaleMax, Math.max(LIMITS.scaleMin, op.scale ?? 1)), 0.01);
        const at = placeAt(op.at, snap);
        const check = placeCheck(r, null, at, spec.footprint(p) * scale);
        if (!check.ok) return check;
        const id = nextId(r.nodes);
        r.nodes.push({
          id,
          family: op.family,
          params,
          at,
          rot: grid((((op.rot ?? 0) % 1) + 1) % 1, 0.01) % 1,
          scale,
          colors: {},
          motion: [],
          slots: {},
          kept: true,
        });
        onPathNotes(r, id, notes);
        return commit(r, { ok: true, id, notes });
      }
      case 'put': {
        const target = find(r, op.parent);
        if (!target) return fail('unknown-node');
        const spec = familySpec(op.family);
        if (!spec || !isKnown('families', op.family)) return fail('unknown-family');
        if (!spec.small) return fail('not-small');
        if (r.nodes.length >= LIMITS.nodes) return fail('limit');
        if (depthOf(r.nodes, target.id) + 1 > LIMITS.stackDepth) return fail('too-deep');
        const slots = slotsOf(target).filter((s) => op.slot === undefined || s.name === op.slot);
        if (!slots.length) return fail('not-allowed');
        const free = slots.filter((s) => (target.slots[s.name] ?? []).length < s.capacity);
        if (!free.length) return fail('slot-full');
        for (const s of free) {
          const fit = fitInSlot(op.family, s, op.seed ?? 1);
          if (!fit) continue;
          const id = nextId(r.nodes);
          const { params, scale, rot } = fit;
          const n: PlanetNode = {
            id,
            family: op.family,
            params,
            rot,
            scale,
            colors: {},
            motion: [],
            slots: {},
            kept: true,
          };
          r.nodes.push(n);
          target.slots[s.name] = [...(target.slots[s.name] ?? []), id];
          touch(r, target.id);
          return commit(r, { ok: true, id, notes });
        }
        return fail('too-big');
      }
      case 'move': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (!isStanding(n)) return fail('not-allowed');
        const at = placeAt(op.at, snap);
        const check = placeCheck(r, n.id, at);
        if (!check.ok) return check;
        n.at = at;
        touch(r, n.id);
        fixConnectors(r, n.id, notes);
        onPathNotes(r, n.id, notes);
        return commit(r, { ok: true, notes });
      }
      case 'rotate': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (n.link) return fail('not-allowed');
        n.rot = grid(((op.rot % 1) + 1) % 1, 0.01) % 1;
        // A long thing on a narrow seat (a cat on a sill) fits only turned along it.
        const p = parentOf(r.nodes, n.id);
        if (p) {
          const slot = slotsOf(p.parent).find((s) => s.name === p.slot);
          if (!slot || !fitsSlotNode(n, slot)) return fail('too-big');
        }
        touch(r, n.id);
        return commit(r, { ok: true, notes });
      }
      case 'scale': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (n.link) return fail('not-allowed');
        n.scale = grid(Math.min(LIMITS.scaleMax, Math.max(LIMITS.scaleMin, op.scale)), 0.01);
        const p = parentOf(r.nodes, n.id);
        if (p) {
          const slot = slotsOf(p.parent).find((s) => s.name === p.slot);
          if (!slot || !fitsSlotNode(n, slot)) return fail('too-big');
        } else {
          const check = placeCheck(r, n.id, n.at!);
          if (!check.ok) return check;
          // Bigger objects push their pipe ends further in; re-check them.
          fixConnectors(r, n.id, notes);
        }
        // Slot positions live in the object's own frame, so what sits in its slots grows with
        // it and still fits; only the object's own fit (above) can change.
        touch(r, n.id);
        return commit(r, { ok: true, notes });
      }
      case 'color': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (op.color === null) delete n.colors[op.slot];
        else n.colors[op.slot] = op.color;
        touch(r, n.id);
        return commit(r, { ok: true, notes });
      }
      case 'material': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (op.material === null) delete n.material;
        else if (isKnown('bodyMaterials', op.material)) n.material = op.material;
        else return fail('not-allowed');
        touch(r, n.id);
        return commit(r, { ok: true, notes });
      }
      case 'motion': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (n.link) return fail('not-allowed');
        const motion = [...new Set(op.motion)].filter((m) => (MOTIONS as readonly string[]).includes(m));
        if (motion.length > LIMITS.motionsPerNode) return fail('limit');
        const moving = new Set([
          ...r.nodes.filter((x) => x.motion.length && x.id !== n.id).map((x) => x.id),
          ...r.show.map((c) => c.node),
        ]);
        if (motion.length && !moving.has(n.id) && moving.size >= LIMITS.movingNodes) return fail('limit');
        n.motion = motion;
        touch(r, n.id);
        return commit(r, { ok: true, notes });
      }
      case 'reroll': {
        const n = find(r, op.id);
        const spec = n ? specOf(n) : undefined;
        if (!n || !spec) return fail('unknown-node');
        // A few tries: new parameters can need more ground than the old ones had.
        let last: EditResult = fail('overlap');
        for (let k = 0; k < 8; k++) {
          const trial = structuredClone(r);
          const t = find(trial, n.id)!;
          t.params = rollParams(spec, makeRng(subSeed(op.seed, `reroll:${k}`)));
          touch(trial, t.id);
          if (isStanding(t)) {
            const check = placeCheck(trial, t.id, t.at!);
            if (!check.ok) {
              last = check;
              continue;
            }
            const tn: string[] = [];
            fixConnectors(trial, t.id, tn);
            notes.push(...tn);
          } else if (t.link) {
            if (connectorProblem(trial.nodes, t.link, connectorWidth(t))) continue;
          } else {
            const p = parentOf(trial.nodes, t.id)!;
            const slot = slotsOf(p.parent).find((s) => s.name === p.slot);
            if (!slot || !fitsSlotNode(t, slot)) {
              last = fail('too-big');
              continue;
            }
          }
          // Children must still fit the (new) slots.
          if (!slotsFit(trial, t.id)) {
            last = fail('too-big');
            continue;
          }
          if (!withinBudget(trial.nodes)) {
            last = fail('budget');
            continue;
          }
          return commit(trial, { ok: true, notes });
        }
        return last;
      }
      case 'remove': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        const tree = subtree(r.nodes, n.id);
        const gone = new Set(tree);
        for (const id of tree) for (const c of connectorsOf(r.nodes, id)) gone.add(c.id);
        const p = parentOf(r.nodes, n.id);
        r.nodes = r.nodes.filter((x) => !gone.has(x.id));
        if (p) {
          const parent = find(r, p.parent.id)!;
          parent.slots[p.slot] = (parent.slots[p.slot] ?? []).filter((c) => c !== n.id);
          if (!parent.slots[p.slot]!.length) delete parent.slots[p.slot];
          touch(r, parent.id);
        }
        r.show = r.show.filter((c) => !gone.has(c.node));
        if (gone.size > 1) notes.push(`${gone.size - 1} more removed with it`);
        return commit(r, { ok: true, notes });
      }
      case 'duplicate': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        if (n.link) return fail('not-allowed');
        const ids = subtree(r.nodes, n.id);
        if (r.nodes.length + ids.length > LIMITS.nodes) return fail('limit');
        // Copies get fresh ids; links inside the copied tree are rewired.
        const map = new Map<string, string>();
        let scratch = [...r.nodes];
        for (const id of ids) {
          const nid = nextId(scratch);
          map.set(id, nid);
          scratch = [...scratch, { ...find(r, id)!, id: nid }];
        }
        const copies = ids.map((id) => {
          const src = structuredClone(find(r, id)!);
          src.id = map.get(id)!;
          src.kept = true;
          for (const k of Object.keys(src.slots)) src.slots[k] = (src.slots[k] ?? []).map((c) => map.get(c)!);
          // Copies start without motion, so the moving-node limit is never crossed silently.
          src.motion = [];
          return src;
        });
        const top = copies[0]!;
        const p = parentOf(r.nodes, n.id);
        if (p) {
          const slot = slotsOf(p.parent).find((s) => s.name === p.slot);
          const list = p.parent.slots[p.slot] ?? [];
          if (!slot || list.length >= slot.capacity) return fail('slot-full');
          r.nodes.push(...copies);
          find(r, p.parent.id)!.slots[p.slot] = [...list, top.id];
        } else {
          const at = freeSpot(r, n.at!, footprintOf(n));
          if (!at) return fail('no-space');
          top.at = at;
          r.nodes.push(...copies);
        }
        return commit(r, { ok: true, id: top.id, notes });
      }
      case 'slot': {
        const n = find(r, op.id);
        const target = find(r, op.parent);
        if (!n || !target) return fail('unknown-node');
        if (!specOf(n)?.small) return fail('not-small');
        if (subtree(r.nodes, n.id).includes(target.id)) return fail('not-allowed');
        const slot = slotsOf(target).find((s) => s.name === op.slot);
        if (!slot) return fail('not-allowed');
        const old = parentOf(r.nodes, n.id);
        const list = (target.slots[op.slot] ?? []).filter((c) => c !== n.id);
        if (list.length >= slot.capacity) return fail('slot-full');
        if (!fitsSlotNode(n, slot)) return fail('too-big');
        if (depthOf(r.nodes, target.id) + 1 + heightOf(r.nodes, n.id) > LIMITS.stackDepth)
          return fail('too-deep');
        if (old) {
          const op2 = find(r, old.parent.id)!;
          op2.slots[old.slot] = (op2.slots[old.slot] ?? []).filter((c) => c !== n.id);
          if (!op2.slots[old.slot]!.length) delete op2.slots[old.slot];
        }
        for (const c of connectorsOf(r.nodes, n.id)) {
          r.nodes = r.nodes.filter((x) => x.id !== c.id);
          r.show = r.show.filter((q) => q.node !== c.id);
          notes.push(`pipe ${c.id} removed: its end went into a slot`);
        }
        delete n.at;
        find(r, target.id)!.slots[op.slot] = [...list, n.id];
        touch(r, target.id);
        touch(r, n.id);
        return commit(r, { ok: true, notes });
      }
      case 'unslot': {
        const n = find(r, op.id);
        if (!n) return fail('unknown-node');
        const p = parentOf(r.nodes, n.id);
        if (!p) return fail('not-allowed');
        const at = placeAt(op.at, snap);
        const check = placeCheck(r, null, at, footprintOf(n));
        if (!check.ok) return check;
        const parent = find(r, p.parent.id)!;
        parent.slots[p.slot] = (parent.slots[p.slot] ?? []).filter((c) => c !== n.id);
        if (!parent.slots[p.slot]!.length) delete parent.slots[p.slot];
        n.at = at;
        touch(r, parent.id);
        touch(r, n.id);
        fixConnectors(r, n.id, notes);
        return commit(r, { ok: true, notes });
      }
      case 'link': {
        const a = find(r, op.a);
        const b = find(r, op.b);
        if (!a || !b) return fail('unknown-node');
        if (a.id === b.id || !isStanding(a) || !isStanding(b)) return fail('not-allowed');
        if (specOf(a)?.small || specOf(b)?.small) return fail('not-allowed');
        const pair = [a.id, b.id].sort().join('|');
        if (r.nodes.some((x) => x.link && [...x.link].sort().join('|') === pair)) return fail('not-allowed');
        if (connectorsOf(r.nodes, a.id).length >= LIMITS.linksPerNode) return fail('limit');
        if (connectorsOf(r.nodes, b.id).length >= LIMITS.linksPerNode) return fail('limit');
        if (r.nodes.length >= LIMITS.nodes) return fail('limit');
        const family = op.family ?? 'pipe';
        const spec = familySpec(family);
        if (!spec || !isKnown('families', family)) return fail('unknown-family');
        if (!spec.span) return fail('not-allowed');
        const params = rollParams(spec, makeRng(op.seed ?? 1));
        const problem = connectorProblem(
          r.nodes,
          [a.id, b.id],
          spec.spanWidth?.(readParams(spec, params)) ?? 0,
        );
        if (problem) return fail(problem);
        const id = nextId(r.nodes);
        r.nodes.push({
          id,
          family,
          params,
          link: [a.id, b.id],
          rot: 0,
          scale: 1,
          colors: {},
          motion: [],
          slots: {},
          kept: true,
        });
        touch(r, a.id);
        touch(r, b.id);
        return commit(r, { ok: true, id, notes });
      }
      case 'cue-add': {
        const n = find(r, op.cue.node);
        if (!n) return fail('unknown-node');
        if (!showActions(n.family).includes(op.cue.do)) return fail('not-allowed');
        if (r.show.length >= LIMITS.showCues) return fail('limit');
        const moving = new Set([
          ...r.nodes.filter((x) => x.motion.length).map((x) => x.id),
          ...r.show.map((c) => c.node),
        ]);
        if (!moving.has(n.id) && moving.size >= LIMITS.movingNodes) return fail('limit');
        const t = grid(Math.min(LIMITS.showSeconds, Math.max(0, op.cue.t)), 0.05);
        r.show = [...r.show, { t, node: n.id, do: op.cue.do }].sort((x, y) => x.t - y.t);
        return commit(r, { ok: true, notes });
      }
      case 'cue-move': {
        const c = r.show[op.index];
        if (!c) return fail('not-allowed');
        c.t = grid(Math.min(LIMITS.showSeconds, Math.max(0, op.t)), 0.05);
        r.show.sort((x, y) => x.t - y.t);
        return commit(r, { ok: true, notes });
      }
      case 'path-add': {
        if (!isKnown('pathKinds', op.kind)) return fail('not-allowed');
        const paths = r.paths ?? [];
        if (paths.length >= LIMITS.paths) return fail('limit');
        const pts: [number, number][] = [];
        for (const p of op.pts ?? []) {
          if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
          const at = placeAt(p, false);
          const last = pts[pts.length - 1];
          if (!last || last[0] !== at[0] || last[1] !== at[1]) pts.push(at);
        }
        if (pts.length < 2) return fail('too-short');
        if (pts.length > LIMITS.pointsPerPath) return fail('limit');
        if (paths.reduce((t, p) => t + p.pts.length, 0) + pts.length > LIMITS.pathPoints)
          return fail('limit');
        const id = nextPathId(paths);
        const path: PlanetPath = {
          id,
          kind: op.kind,
          pts,
          width: grid(
            Math.min(
              LIMITS.pathWidthMax,
              Math.max(LIMITS.pathWidthMin, op.width ?? PATH_WIDTH[op.kind] ?? 0.012),
            ),
            0.001,
          ),
          color: op.color ?? null,
          kept: true,
        };
        if (op.ends) {
          const ends = op.ends.map((e) => {
            const n = e ? find(r, e) : undefined;
            return n && isStanding(n) ? n.id : null;
          }) as [string | null, string | null];
          if (ends[0] || ends[1]) path.ends = ends;
        }
        r.paths = [...paths, path];
        const over = pathBlockers(
          r.nodes,
          resolvePath(r.nodes, path),
          path.width,
          new Set(path.ends?.filter((e) => e !== null)),
        );
        for (const o of over) notes.push(`path ${id} runs over ${o}`);
        return commit(r, { ok: true, id, notes });
      }
      case 'path-set': {
        const p = r.paths?.find((x) => x.id === op.id);
        if (!p) return fail('unknown-node');
        if (op.kind !== undefined) {
          if (!isKnown('pathKinds', op.kind)) return fail('not-allowed');
          p.kind = op.kind;
        }
        if (op.width !== undefined)
          p.width = grid(Math.min(LIMITS.pathWidthMax, Math.max(LIMITS.pathWidthMin, op.width)), 0.001);
        if (op.color !== undefined) p.color = op.color;
        p.kept = true;
        return commit(r, { ok: true, notes });
      }
      case 'path-remove': {
        const before = r.paths?.length ?? 0;
        r.paths = (r.paths ?? []).filter((x) => x.id !== op.id);
        if (r.paths.length === before) return fail('unknown-node');
        if (!r.paths.length) delete r.paths;
        return commit(r, { ok: true, notes });
      }
      case 'path-erase': {
        const c = toVec(op.at[0], op.at[1]);
        const rad = Math.max(0, Math.min(0.5, op.radius));
        const out: PlanetPath[] = [];
        let changed = false;
        for (const p of r.paths ?? []) {
          // Pieces of the path outside the eraser, in order; a tied end stays tied if it survives.
          const keep = p.pts.map(([lon, lat]) => angle(toVec(lon, lat), c) > rad);
          if (keep.every(Boolean)) {
            out.push(p);
            continue;
          }
          changed = true;
          const runs: [number, number][] = [];
          let start = -1;
          keep.forEach((k, i) => {
            if (k && start < 0) start = i;
            if ((!k || i === keep.length - 1) && start >= 0) {
              runs.push([start, k ? i : i - 1]);
              start = -1;
            }
          });
          for (const [s0, s1] of runs) {
            if (s1 - s0 < 1) continue;
            const piece: PlanetPath = {
              ...structuredClone(p),
              pts: p.pts.slice(s0, s1 + 1),
              kept: true,
            };
            const first = s0 === 0 ? (p.ends?.[0] ?? null) : null;
            const last = s1 === p.pts.length - 1 ? (p.ends?.[1] ?? null) : null;
            if (first || last) piece.ends = [first, last];
            else delete piece.ends;
            // The first piece keeps the id; later ones get new ids.
            piece.id = out.some((x) => x.id === p.id) ? nextPathId([...(r.paths ?? []), ...out]) : p.id;
            out.push(piece);
          }
        }
        if (!changed) return fail('not-allowed');
        if (out.length > LIMITS.paths) return fail('limit');
        r.paths = out;
        if (!out.length) delete r.paths;
        return commit(r, { ok: true, notes });
      }
      case 'cue-remove': {
        if (!r.show[op.index]) return fail('not-allowed');
        r.show.splice(op.index, 1);
        return commit(r, { ok: true, notes });
      }
      case 'event': {
        if (!op.event) {
          delete r.event;
          return commit(r, { ok: true, notes });
        }
        if (!isKnown('events', op.event)) return fail('not-allowed');
        r.event = op.event;
        return commit(r, { ok: true, notes });
      }
      case 'air': {
        const at = r.atmosphere;
        if (op.tint !== undefined) at.tint = op.tint;
        if (op.glow !== undefined) at.glow = grid(Math.min(1, Math.max(0, op.glow)), 0.01);
        if (op.aurora !== undefined) {
          const v = grid(Math.min(1, Math.max(0, op.aurora)), 0.01);
          if (v > 0) at.aurora = v;
          else delete at.aurora;
        }
        return commit(r, { ok: true, notes });
      }
      case 'form': {
        if (!op.kind) delete r.form;
        else {
          if (!isKnown('forms', op.kind)) return fail('not-allowed');
          const amount = grid(Math.min(1, Math.max(0, op.amount ?? r.form?.amount ?? 0.6)), 0.01);
          if (amount > 0) r.form = { kind: op.kind, amount };
          else delete r.form;
        }
        return commit(r, { ok: true, notes });
      }
      case 'terrain': {
        if (!op.kind) delete r.terrain;
        else {
          if (!isKnown('terrains', op.kind)) return fail('not-allowed');
          const clamp = (x: number, lo: number, hi: number) => grid(Math.min(hi, Math.max(lo, x)), 0.01);
          r.terrain = {
            kind: op.kind,
            height: clamp(op.height ?? r.terrain?.height ?? 0.6, 0.05, 1),
            sea: clamp(op.sea ?? r.terrain?.sea ?? 0, 0, LIMITS.seaMax),
          };
        }
        return commit(r, { ok: true, notes });
      }
      case 'ring': {
        const ring = r.rings[op.index];
        if (!ring) return fail('unknown-node');
        if (op.style !== undefined) {
          if (!isKnown('ringStyles', op.style)) return fail('not-allowed');
          ring.style = op.style;
        }
        if (op.color !== undefined) ring.color = op.color;
        return commit(r, { ok: true, notes });
      }
      case 'accessory-add': {
        if (!isKnown('accessories', op.kind)) return fail('not-allowed');
        const places = accessoryPlaces(op.kind);
        const kept = (r.accessories ?? []).filter(
          (x) => x.kind !== op.kind && !accessoryPlaces(x.kind).some((p) => places.includes(p)),
        );
        if (kept.length >= LIMITS.accessories) return fail('not-allowed');
        kept.push({
          kind: op.kind,
          color: op.color ?? null,
          tilt: accessoryTilt(op.tilt ?? 0),
        });
        r.accessories = kept;
        return commit(r, { ok: true, notes });
      }
      case 'accessory-set': {
        const a = r.accessories?.find((x) => x.kind === op.kind);
        if (!a) return fail('unknown-node');
        if (op.color !== undefined) a.color = op.color;
        if (op.tilt !== undefined) a.tilt = accessoryTilt(op.tilt);
        return commit(r, { ok: true, notes });
      }
      case 'accessory-remove': {
        const before = r.accessories?.length ?? 0;
        r.accessories = (r.accessories ?? []).filter((x) => x.kind !== op.kind);
        if (r.accessories.length === before) return fail('unknown-node');
        if (!r.accessories.length) delete r.accessories;
        return commit(r, { ok: true, notes });
      }
      default:
        // An operation this version does not know (e.g. from a newer app).
        return fail('not-allowed');
    }
  }

  return {
    get recipe() {
      return current;
    },
    apply(op) {
      try {
        return run(op);
      } catch (err) {
        return fail('invalid', { notes: [String(err).slice(0, 120)] });
      }
    },
    canPlace(id, at, rad) {
      return placeCheck(current, id, placeAt(at, snap), rad);
    },
    undo() {
      const prev = past.pop();
      if (!prev) return false;
      future.push(current);
      current = prev;
      return true;
    },
    redo() {
      const next = future.pop();
      if (!next) return false;
      past.push(current);
      current = next;
      return true;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    get snap() {
      return snap;
    },
    set snap(v: boolean) {
      snap = v;
    },
    replace(recipe) {
      past.push(current);
      if (past.length > keep) past.shift();
      future.length = 0;
      current = validatePlanet(recipe).recipe;
    },
  };
}

/** A tilt clamped to ±`LIMITS.accessoryTilt` on the validator's 0.001 grid. */
function accessoryTilt(t: number): number {
  const m = LIMITS.accessoryTilt;
  return grid(Math.min(m, Math.max(-m, Number.isFinite(t) ? t : 0)), 0.001);
}
