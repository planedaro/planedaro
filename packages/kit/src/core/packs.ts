/**
 * Content packs (K13), the part without three.js: which packs are loaded, which ids belong to
 * them, and how a page fetches a pack only when a planet needs it.
 *
 * A pack brings families, styles or topics (see `registerPack()` in `@planedaro/kit/planet`). A
 * recipe that uses one names it in `packs`, with the version it was made with. Reading a share
 * code or a file first loads the packs it names, then validates; a pack this page does not
 * offer leaves its objects out with a warning, and the rest of the planet still opens.
 *
 * SAFETY: a recipe is untrusted and can only name packs. What is loaded, and from where, is
 * decided by the page alone, through `offerPackSource()`.
 */
import { ID_PATTERN, ids, isKnown, ownerOf, register, type IdListName } from './registry';
import type { PlanetRecipe } from './recipe';

/** A pack by name and version, as written in a recipe. */
export interface PackRef {
  id: string;
  /** "major.minor.patch". */
  version: string;
}

/** Packs one recipe may name. */
export const MAX_PACKS = 12;
/** What a pack version looks like: "1.2.0". */
export const VERSION_PATTERN = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

const loaded = new Map<string, PackRef>();
const sources = new Map<string, () => Promise<unknown>>();
const pending = new Map<string, Promise<void>>();
/** What each pack being loaded is waiting for. */
const waiting = new Map<string, readonly string[]>();

/** The packs that are loaded now, in the order they came. */
export function loadedPacks(): PackRef[] {
  return [...loaded.values()].map((p) => ({ ...p }));
}

/** The loaded pack with this id, or undefined. */
export function loadedPack(id: string): PackRef | undefined {
  const p = loaded.get(id);
  return p && { ...p };
}

/** -1, 0 or 1: how two versions compare. */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1;
  return 0;
}

/**
 * Marks a pack as loaded and gives it its ids. Throws, and changes nothing, when the pack or one
 * of its ids is not valid, or when an id is taken: two packs must never fight over a name.
 * Used by `registerPack()`; call that one to add a pack.
 */
export function claimPack(ref: PackRef, add: Partial<Record<IdListName, readonly string[]>>): void {
  if (!ID_PATTERN.test(ref.id)) throw new Error(`planedaro: "${ref.id}" is not a pack id`);
  if (!VERSION_PATTERN.test(ref.version))
    throw new Error(`planedaro: pack "${ref.id}" has no valid version (${ref.version})`);
  if (loaded.has(ref.id)) throw new Error(`planedaro: pack "${ref.id}" is already loaded`);
  for (const list of Object.keys(add) as IdListName[]) {
    if (!ids(list).length) throw new Error(`planedaro: pack "${ref.id}": unknown list "${list}"`);
    const own = add[list] ?? [];
    for (const [i, id] of own.entries()) {
      if (!ID_PATTERN.test(id)) throw new Error(`planedaro: pack "${ref.id}": "${id}" is not a valid id`);
      if (isKnown(list, id) || own.indexOf(id) !== i)
        throw new Error(
          `planedaro: pack "${ref.id}": ${list} "${id}" is taken (${ownerOf(list, id) ?? 'built in'})`,
        );
    }
  }
  register(add, ref.id);
  loaded.set(ref.id, { id: ref.id, version: ref.version });
}

/** The loaded packs a recipe takes something from, by id; empty for a planet of built-in things. */
export function packsIn(r: Pick<PlanetRecipe, 'mix' | 'body' | 'nodes' | 'accessories'>): PackRef[] {
  if (loaded.size === 0) return [];
  const used = new Set<string>();
  const see = (owner: string | undefined) => {
    if (owner) used.add(owner);
  };
  see(ownerOf('topics', r.mix.topic));
  see(ownerOf('styles', r.mix.style));
  see(ownerOf('bodyMaterials', r.body.material));
  for (const n of r.nodes) {
    if (n.family) see(ownerOf('families', n.family));
    if (n.material) see(ownerOf('bodyMaterials', n.material));
  }
  for (const a of r.accessories ?? []) see(ownerOf('accessories', a.kind));
  return [...used].sort().flatMap((id) => loadedPack(id) ?? []);
}

/** Reads the untrusted `packs` field of a recipe: well-formed entries only, each pack once. */
export function readPackRefs(raw: unknown): PackRef[] {
  if (!Array.isArray(raw)) return [];
  const out: PackRef[] = [];
  for (const x of raw.slice(0, MAX_PACKS)) {
    const { id, version } = (typeof x === 'object' && x !== null ? x : {}) as Partial<PackRef>;
    if (typeof id !== 'string' || !ID_PATTERN.test(id) || out.some((p) => p.id === id)) continue;
    if (typeof version !== 'string' || !VERSION_PATTERN.test(version)) continue;
    out.push({ id, version });
  }
  return out;
}

/**
 * Tells the page how to get a pack when a planet needs it. `load` must register the pack (it
 * runs at most once, again only after a failure). `offerPack()` in `@planedaro/kit/planet` does
 * this for a module that exports a pack.
 */
export function offerPackSource(id: string, load: () => Promise<unknown>): void {
  if (!ID_PATTERN.test(id)) throw new Error(`planedaro: "${id}" is not a pack id`);
  sources.set(id, load);
}

/** Ids of the packs this page has or can load. */
export function availablePacks(): string[] {
  return [...new Set([...loaded.keys(), ...sources.keys()])].sort();
}

/** Whether loading `id` is waiting, directly or through others, for `target`. */
function waitsFor(id: string, target: string, seen = new Set<string>()): boolean {
  if (id === target) return true;
  if (seen.has(id)) return false;
  seen.add(id);
  return (waiting.get(id) ?? []).some((next) => waitsFor(next, target, seen));
}

/**
 * Loads packs that are offered and not loaded yet. Never throws; returns the ids still missing.
 * A pack that loads what it needs passes its own id as `by`: packs that need each other are then
 * reported as missing instead of waiting for each other for ever.
 */
export async function loadPacks(wanted: readonly string[], by?: string): Promise<string[]> {
  const list = [...new Set(wanted)];
  if (by !== undefined) waiting.set(by, list);
  await Promise.all(
    list.map(async (id) => {
      const source = sources.get(id);
      if (loaded.has(id) || !source) return;
      if (by !== undefined && waitsFor(id, by)) return;
      let run = pending.get(id);
      if (!run) {
        run = (async () => {
          try {
            await source();
          } catch {
            // Offline or a broken pack: the planet opens without it, and a later try may work.
          } finally {
            pending.delete(id);
            waiting.delete(id);
          }
        })();
        pending.set(id, run);
      }
      await run;
    }),
  );
  return list.filter((id) => !loaded.has(id));
}

/** Loads the packs that untrusted, parsed recipes name (see `loadPacks()`). */
export async function loadPacksOf(raws: readonly unknown[]): Promise<void> {
  const wanted = raws.flatMap((raw) =>
    readPackRefs((raw as { packs?: unknown } | null | undefined)?.packs).map((p) => p.id),
  );
  if (wanted.length) await loadPacks(wanted);
}

/** Forgets every loaded and offered pack. Meant for tests, together with `resetRegistry()`. */
export function resetPacks(): void {
  loaded.clear();
  sources.clear();
  pending.clear();
  waiting.clear();
}
