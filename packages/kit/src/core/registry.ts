/**
 * Runtime registry of known ids. Starts with the built-in catalogue and can be extended
 * with `register()`, so a site or plug-in can add its own families, motions or materials
 * without forking the library. The validator accepts any registered id.
 */
import {
  ACTIONS,
  BODY_MATERIALS,
  CLIMATES,
  CONVERSIONS,
  DWELLERS,
  EVENTS,
  FAMILIES,
  MOODS,
  MOON_KINDS,
  MOTIONS,
  PATH_KINDS,
  RING_STYLES,
  SECRETS,
  SIZES,
  STYLES,
  SYMMETRY,
  TOPICS,
} from './catalog';

/** Names of the id lists that `register()` can extend. */
export type IdListName =
  | 'topics'
  | 'styles'
  | 'dwellers'
  | 'actions'
  | 'moods'
  | 'climates'
  | 'secrets'
  | 'sizes'
  | 'bodyMaterials'
  | 'families'
  | 'conversions'
  | 'motions'
  | 'ringStyles'
  | 'moonKinds'
  | 'symmetry'
  | 'pathKinds'
  | 'events';

const BUILT_IN: Record<IdListName, readonly string[]> = {
  topics: TOPICS,
  styles: STYLES,
  dwellers: DWELLERS,
  actions: ACTIONS,
  moods: MOODS,
  climates: CLIMATES,
  secrets: SECRETS,
  sizes: SIZES,
  bodyMaterials: BODY_MATERIALS,
  families: FAMILIES,
  conversions: CONVERSIONS,
  motions: MOTIONS,
  ringStyles: RING_STYLES,
  moonKinds: MOON_KINDS,
  symmetry: SYMMETRY,
  pathKinds: PATH_KINDS,
  events: EVENTS,
};

/** Ids must be short kebab-case words. */
export const ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

const lists = new Map<IdListName, string[]>(
  (Object.keys(BUILT_IN) as IdListName[]).map((k) => [k, [...BUILT_IN[k]]]),
);

/** All ids currently known for a list, built-ins first. */
export function ids(list: IdListName): readonly string[] {
  return lists.get(list) ?? [];
}

/** True if `id` is known in `list`. */
export function isKnown(list: IdListName, id: unknown): id is string {
  return typeof id === 'string' && (lists.get(list)?.includes(id) ?? false);
}

/** What `register()` takes: extra ids per list, e.g. `{ families: ['my-boat'] }`. */
export interface Registration {
  [list: string]: readonly string[] | undefined;
}

/**
 * Adds ids to one or more lists. Invalid or duplicate ids are ignored.
 * Returns the ids that were actually added, per list.
 *
 * @example register({ families: ['submarine'], motions: ['dive'] })
 */
export function register(
  add: Partial<Record<IdListName, readonly string[]>>,
): Partial<Record<IdListName, string[]>> {
  const added: Partial<Record<IdListName, string[]>> = {};
  for (const key of Object.keys(add) as IdListName[]) {
    const list = lists.get(key);
    if (!list) continue;
    for (const id of add[key] ?? []) {
      if (typeof id === 'string' && ID_PATTERN.test(id) && !list.includes(id)) {
        list.push(id);
        (added[key] ??= []).push(id);
      }
    }
  }
  return added;
}

/** Restores the built-in lists. Meant for tests. */
export function resetRegistry(): void {
  for (const k of Object.keys(BUILT_IN) as IdListName[]) lists.set(k, [...BUILT_IN[k]]);
}
