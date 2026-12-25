/**
 * Content packs (K13): themed content that comes as one piece and is loaded only when needed.
 *
 *   import { registerPack, offerPack } from '@planedaro/kit/planet';
 *
 *   registerPack(myPack);                                  // now, or
 *   offerPack('my-pack', () => import('./my-pack.js'));    // when a planet names it
 *
 * The kit adds its own packs through this same door, so a pack from outside can do everything
 * they do. Loading a pack adds to the choices; it never changes a planet that does not use it.
 */
import { claimPack, loadPacks, loadedPack, offerPackSource, type PackRef } from '../core/packs';
import { registerCreatureFamily } from '../core/catalog';
import { isKnown } from '../core/registry';
import { familySpec, registerFamilySpec, type FamilySpec } from '../mixer/families';
import { registerStyle, type MaterialRole, type StyleSpec } from '../mixer/styles';
import { registerTopic, type TopicRule } from '../mixer/topics';
import { registerShowActions } from '../mixer/show';
import { registerFamilyBuilder } from '../families/index';
import type { FamilyBuilder } from '../families/parts';
import { en } from '../locales/en';
import { tr } from '../locales/tr';
import type { Locale } from '../locales/types';
import { registerAccessory, type AccessorySpec } from './accessories';
import { CLEAR_GLASS_FAMILIES, FAMILY_MAIN_ROLE } from './build';
import { registerCoats, type SkinColors } from './skins';

/** One object family of a pack: what the mixer knows about it and how it is built. */
export interface PackFamily {
  spec: FamilySpec;
  build: FamilyBuilder;
  /** The material role that the object's own colour and material change (default `wood`). */
  main?: MaterialRole;
  /** Set it when the builder uses `ctx.clearGlass` (see-through glass, for bowls and globes). */
  clearGlass?: boolean;
  /** For a creature: its coat colours per value of its `coat` parameter ('' when it has one). */
  coats?: Record<string, SkinColors>;
  /** Show actions it can do besides the common ones (see `showActions()`). */
  actions?: readonly string[];
}

/** Display names of a pack's ids in one language. */
export type PackNames = Partial<
  Pick<Locale['names'], 'families' | 'styles' | 'topics' | 'accessories' | 'bodyMaterials'>
>;

/** A content pack. Its ids share the kit's namespace: an id that is taken is refused. */
export interface PlanetPack extends PackRef {
  /** Packs that must be loaded before this one. */
  needs?: readonly string[];
  families?: readonly PackFamily[];
  styles?: readonly StyleSpec[];
  topics?: readonly TopicRule[];
  /** Things the whole planet can wear. */
  accessories?: readonly AccessorySpec[];
  /**
   * Materials that the planet's body and objects can be made of while the pack is loaded. Their
   * painters must be registered wherever painting happens (see `registerPainter`).
   */
  bodyMaterials?: readonly string[];
  /** Names for the kit's own two languages; for another one, add them to your `Locale`. */
  names?: { en: PackNames; tr: PackNames };
}

/** Every family a topic rule mentions. */
function familiesOf(t: TopicRule): string[] {
  const out = [t.hero.family];
  const fills = [t.hero.fill];
  for (const g of t.groups) {
    out.push(g.family, ...(g.near ?? []));
    fills.push(g.fill);
  }
  for (const f of fills) for (const set of f?.sets ?? []) for (const item of set) out.push(item.family);
  for (const c of t.connectors ?? []) out.push(c.family, ...c.between);
  for (const w of t.show?.waves ?? []) out.push(w.family);
  return out;
}

/**
 * Loads a pack: its families, styles and topics can be mixed, edited, built and shared from now
 * on. Throws, and changes nothing, when the pack is broken: an id is taken or malformed, a pack
 * it needs is missing, or a topic mentions a family nobody knows.
 */
export function registerPack(pack: PlanetPack): void {
  const families = pack.families ?? [];
  const styles = pack.styles ?? [];
  const topics = pack.topics ?? [];
  const accessories = pack.accessories ?? [];
  for (const need of pack.needs ?? [])
    if (!loadedPack(need)) throw new Error(`planedaro: pack "${pack.id}" needs pack "${need}"`);
  const own = new Set(families.map((f) => f.spec.id));
  for (const t of topics)
    for (const f of familiesOf(t))
      if (!own.has(f) && !familySpec(f))
        throw new Error(`planedaro: pack "${pack.id}": topic "${t.id}" uses unknown family "${f}"`);
  claimPack(pack, {
    families: families.map((f) => f.spec.id),
    styles: styles.map((s) => s.id),
    topics: topics.map((t) => t.id),
    accessories: accessories.map((a) => a.id),
    bodyMaterials: pack.bodyMaterials ?? [],
  });
  // Nothing below can fail: the pack is in completely or not at all.
  for (const f of families) {
    registerFamilySpec(f.spec);
    registerFamilyBuilder(f.spec.id, f.build);
    FAMILY_MAIN_ROLE[f.spec.id] = f.main ?? 'wood';
    if (f.clearGlass) CLEAR_GLASS_FAMILIES.add(f.spec.id);
    if (f.spec.creature) registerCreatureFamily(f.spec.id);
    if (f.coats) registerCoats(f.spec.id, f.coats);
    if (f.actions) registerShowActions(f.spec.id, f.actions);
  }
  for (const s of styles) registerStyle(s);
  for (const t of topics) registerTopic(t);
  for (const a of accessories) registerAccessory(a);
  for (const [locale, names] of [
    [en, pack.names?.en],
    [tr, pack.names?.tr],
  ] as const)
    for (const list of ['families', 'styles', 'topics', 'accessories', 'bodyMaterials'] as const)
      for (const [id, name] of Object.entries(names?.[list] ?? {}))
        // Only names of the pack's own ids: a pack cannot rename what the kit calls a house.
        if (isKnown(list, id) && !(id in locale.names[list])) locale.names[list][id] = name;
}

/** What a pack module exports: the pack itself, as `default` or as `pack`. */
export type PackModule = PlanetPack | { default: PlanetPack } | { pack: PlanetPack };

const packOf = (m: PackModule): PlanetPack => ('default' in m ? m.default : 'pack' in m ? m.pack : m);

/**
 * Offers a pack without loading it: it is fetched the first time a share code, a file or
 * `loadPacks()` asks for it. The packs it `needs` are loaded first, if they are offered too.
 */
export function offerPack(id: string, load: () => Promise<PackModule>): void {
  offerPackSource(id, async () => {
    const pack = packOf(await load());
    if (pack.id !== id) throw new Error(`planedaro: pack "${id}" came as "${pack.id}"`);
    if (pack.needs?.length) await loadPacks(pack.needs, id);
    registerPack(pack);
  });
}
