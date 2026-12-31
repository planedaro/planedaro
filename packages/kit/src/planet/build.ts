/**
 * Builds a planet from a recipe: the painted hull, every object from its family, placed and
 * standing on the surface, then the craft pass (rivets, lights and steam gathered into one
 * instanced mesh each, static parts baked per material).
 *
 * The planet does not own lights, camera or renderer. Apply `moodLight(recipe.mix.mood)` to
 * your own scene; call `update()` before each render and `dispose()` when the planet goes.
 */
import {
  BatchedMesh,
  Box3,
  BufferGeometry,
  Euler,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  Vector3,
  type Camera,
  type InstancedMesh,
  type Material,
  type Raycaster,
} from 'three';
import { LIMITS, type PlanetNode, type PlanetRecipe } from '../core/recipe';
import { validatePlanet } from '../core/validate';
import { hash32, makeRng, subSeed } from '../core/rng';
import { mix, parseHex, toHex } from '../materials/color';
import { makeMaterial, disposeMaterial } from '../materials/material';
import type { PaintClient } from '../materials/client';
import type { PaintRequest } from '../materials/paint';
import { bake, type BakeStats } from '../craft/bake';
import { bulbs, glowMaterial, setNight as applyNight, type Bulbs } from '../craft/light';
import { instances } from '../craft/repeat';
import { surfacePoint } from '../craft/place';
import { MARKER_COST, familySpec, readParams, slotPosition } from '../mixer/families';
import { ACTION_SECONDS } from '../mixer/show';
import { misfitSlotChildren, slotsOf, subtree } from '../edit/rules';
import { PLAYED_MOTIONS, actionU, addAction, addMotion, restPose } from './motion';
import { connectorEnds } from '../mixer/mix';
import { HULL_COST, HULL_RADIUS, TRIANGLE_BUDGET } from '../mixer/mix';
import { MATERIAL_ROLES, styleSpec, type MaterialRole, type RoleSpec } from '../mixer/styles';
import {
  applyForm,
  familyBuilder,
  outlineMaterial,
  type FamilyContext,
  type MarkKind,
} from '../families/index';
import { steamVents, type Steam } from './steam';
import { tempoSpeed } from './mood';
import { makePicker } from './pick';
import { LAND_PAINT, buildGround, type Ground } from './ground';
import { fitAccessory, standOn } from './stand';
import { makeSurface, type Surface } from '../mixer/surface';
import { pathTriangles } from '../mixer/paths';
import { makeCreatures, poseCreatures, tapCreature } from './living';
import { ACTION_PARTICLES, makeParticles, type Emitter, type Particles } from './particles';
import { makeAir } from './atmosphere';
import { makeSecretScene, secretKeeper, type SecretScene } from './secrets';
import { topicRule } from '../mixer/topics';
import { makeOrbiters } from './orbiters';
import { accessoryCovers, buildAccessory, type AccessoryContext } from './accessories';
import { buildPaths, type BuiltPaths } from './paths';
import { eventNight, eventSeconds, makeEventRig, type EventPiece, type EventRig } from './events';

/** Reach of a planet without rings or moons: the hull plus its tallest objects (planet radii). */
export const REACH_BASE = 1.3;
import { offset, toVec } from '../core/sphere';
import { FIGURINE, clearGlassMaterial, coatKey, plainSkin, skinColors } from './skins';

/** What to paint. `object` maps are square and repeat; the hull wraps around the sphere. */
export interface MaterialRequest {
  /** "hull" or a material role. */
  key: string;
  paint: PaintRequest;
  object: boolean;
  /** Texture repeats (the hull repeats around the planet, see `StyleSpec.hullRepeat`). */
  repeat: [number, number];
}

/** Turns a request into a material. The default paints it with the kit's material painters. */
export type MaterialSource = (req: MaterialRequest) => Promise<Material>;

/** A material source that paints with a PaintClient (Web Workers) and wraps the maps. */
export function paintedMaterials(painter: PaintClient): MaterialSource {
  return async (req) => makeMaterial(await painter.paint(req.paint), { wrapX: true, repeat: req.repeat });
}

/**
 * The hull's material request (K9: shared with the galaxy view, whose middle level draws the hull
 * alone, so a planet looks the same up close and from afar). `width` is the texture width; the
 * height is half of it. The recipe must already be validated.
 */
export function hullRequest(recipe: PlanetRecipe, width: number): MaterialRequest {
  const style = styleSpec(recipe.mix.style);
  return {
    key: 'hull',
    object: false,
    repeat: [style.hullRepeat, style.hullRepeat],
    paint: {
      material: recipe.body.material,
      // 0.4: under terrain the hull is a pale stone; the land's own colours lie over it.
      main: recipe.terrain ? LAND_PAINT.main : recipe.palette.main,
      accent: recipe.terrain ? LAND_PAINT.accent : recipe.palette.accent,
      wear: recipe.body.wear,
      seed: subSeed(recipe.seed, 'hull'),
      width,
      height: width / 2,
    },
  };
}

/** Options of `buildPlanet()`: where materials come from, hull detail and night. */
export interface BuildOptions {
  materials: MaterialSource;
  /** Hull sphere segments around, 16..128 (default 128; the triangle budget assumes 128 at most). */
  hullSegments?: number;
  /** Texture size of object materials (default 512) and hull width (default 1024). */
  objectTexture?: number;
  hullTexture?: number;
  /**
   * K7: the planet's secret was found before (a site remembers it, for example in its own
   * storage): no hint glints and the keeper does nothing. The kit itself stores nothing.
   */
  secretFound?: boolean;
  /** K7: called once, when the secret opens (tap on its keeper). */
  onSecret?: (kind: string) => void;
  /**
   * Stops the build: after each painting step the build checks it and, once aborted, frees
   * what it made so far and rejects with the signal's reason. A page that removes a planet
   * while it builds then does no more work for it.
   */
  signal?: AbortSignal;
  /**
   * K15: plays the recipe's event as a calm, short breath instead (for visitors who ask for
   * reduced motion; `<planedaro-planet>` sets it from `prefers-reduced-motion`).
   */
  calmEvents?: boolean;
}

/** What `buildPlanet()` built: nodes built and skipped, triangles, draw calls, time. */
export interface BuildStats {
  /** Nodes built (slot children included) and nodes skipped (unknown family, a slot child that does not fit its slot, a pipe whose ends are missing or too far apart). */
  built: number;
  skipped: number;
  /** Nodes left out because they would have taken the planet over `TRIANGLE_BUDGET`. */
  overBudget: number;
  /** K14: nodes left out because they stand under an accessory (inside a hat, under a scarf). */
  underAccessories: number;
  /** Triangles counted while building (an upper bound of what the planet draws per pass). */
  triangles: number;
  /** What the validator changed in the recipe it was given (empty for a mixed recipe). */
  warnings: string[];
  rivets: number;
  lights: number;
  vents: number;
  /** Nodes posed every frame (looping motion or a part in the poke show). */
  moving: number;
  bake: BakeStats;
  ms: number;
}

/** A see-through copy of an object for previews while editing. */
export interface Ghost {
  object: Object3D;
  /** Stands the ghost at a surface position (recipe coordinates), turned and scaled. */
  place(at: readonly [number, number], rot?: number, scale?: number): void;
  dispose(): void;
}

/** A built planet: the three.js object, per-frame update, poke, picking helpers and dispose. */
export interface BuiltPlanet {
  /** Add this to your scene. Turn `object.rotation.y` to spin the planet. */
  object: Group;
  /** True when the planet has moving parts (gears, hands, steam). */
  animated: boolean;
  /**
   * Call before each render. Halos turn to the camera; with `playing` the planet clock
   * advances by `dt` seconds (scaled by the tempo card); a running poke show advances by
   * `showDt` (default `dt`) whether playing or not (it was asked for). The show is a timeline in
   * real seconds: pass the real time since the last frame, so a slow device draws fewer frames
   * of it instead of playing it slower. Returns true when something moved.
   */
  update(dt: number, camera: Camera, playing: boolean, showDt?: number): boolean;
  /** Seconds the poke show lasts, the event included (0 when the recipe has neither). */
  showLength: number;
  /** K15: seconds of the event at the start of the poke show (0 without one); the cues follow it. */
  readonly eventLength: number;
  /**
   * K15b: how far night has fallen right now (0 day, 1 night). `setNight()`'s value, moved by an
   * event that darkens or lights the town; a stage lights its scene to match.
   */
  readonly night: number;
  /** True while the poke show plays. */
  readonly showing: boolean;
  /** Starts the poke show from the beginning; returns its length in seconds. */
  poke(): number;
  /**
   * A tap on an object (K7): a creature hops happily, the secret's keeper opens the secret.
   * Returns what happened, or null when the object does nothing on its own.
   */
  tap(id: string): 'creature' | 'secret' | null;
  /** Seconds into the poke show where the action's finale starts (-1: none). */
  readonly finaleAt: number;
  /** The object that hides the planet's secret (null without a secret). */
  readonly secretKeeper: string | null;
  /** True once the secret has opened (or when it was found before: `secretFound`). */
  readonly secretFound: boolean;
  /** Opens the secret as if its keeper were tapped; false when there is none or it was found. */
  revealSecret(): boolean;
  /**
   * K9: radius of everything that belongs to the planet, rings and moons included (planet space).
   * A viewer frames the planet with it (`Stage.frame` does) so moons stay in the picture.
   */
  readonly reach: number;
  /** 0.4: the ground everything stands on: the plain ball, or the planet's form and terrain. */
  readonly surface: Surface;
  /** Ids of the creatures on the planet (they walk, so the editor treats them gently). */
  readonly creatures: readonly string[];
  /** K14: the accessories the planet wears as built (one over the triangle budget is left off). */
  readonly accessories: readonly string[];
  /** Where an object is right now, in the planet's own space (creatures move), or null. */
  locate(id: string, target?: Vector3): Vector3 | null;
  /**
   * Jumps the planet clock and/or the show to a moment (for a timeline slider). Poses are
   * computed from time, so any moment looks the same however it was reached. `show < 0` stops it.
   */
  seek(t: { clock?: number; show?: number }): void;
  /** 0.4: the planet clock right now (seconds of its own time), as `seek()` takes it. */
  readonly clock: number;
  /** The object under a ray (a slot child before what it sits on), or null. */
  pick(raycaster: Raycaster): { id: string; point: Vector3 } | null;
  /**
   * Hides objects (with what sits in their slots and the pipes that end at them) without a
   * rebuild, e.g. while one is dragged. `null` or an empty list shows everything again.
   */
  hide(ids: readonly string[] | null): void;
  /**
   * A free-standing copy of an object (and its slot children) to drag around; add
   * `ghost.object` to `planet.object` and move it with `place`. Null for unknown ids.
   */
  ghost(id: string): Ghost | null;
  /** 0 = day, 1 = night. */
  setNight(t: number): void;
  /** Frees every geometry, material and texture the planet made. */
  dispose(): void;
  stats: BuildStats;
}

/** Families with see-through glass (`ctx.clearGlass`): it is only made when one is on the planet. */
export const CLEAR_GLASS_FAMILIES = new Set(['bowl']);

/** The material role that an object's "main" colour and its material choice change. */
export const FAMILY_MAIN_ROLE: Record<string, MaterialRole> = {
  house: 'wall',
  tower: 'metal',
  clock: 'wall',
  lantern: 'trim',
  tree: 'foliage',
  crate: 'wood',
  pot: 'stone',
  pipe: 'metal',
  // K6c
  bridge: 'wood',
  fence: 'wood',
  pole: 'wood',
  tent: 'roof',
  greenhouse: 'metal',
  windmill: 'wall',
  bush: 'foliage',
  flower: 'foliage',
  rock: 'stone',
  desk: 'wood',
  chair: 'wood',
  shelf: 'wood',
  lamp: 'trim',
  book: 'wallAlt',
  mug: 'wallAlt',
  teapot: 'metal',
  sign: 'wood',
  flag: 'roof',
  antenna: 'metal',
  stairs: 'stone',
  wagon: 'wood',
  balloon: 'roof',
  birdhouse: 'wood',
  telescope: 'metal',
  boat: 'wood',
  forge: 'stone',
  gramophone: 'trim',
  mailbox: 'metal',
  tools: 'metal',
};

/** 0.4: fewest and most triangles the drawn ground (land and sea) of a planet takes. */
export const GROUND_TRIANGLES = [16_000, 44_000] as const;
/** Kept aside for clouds, polar lights, rings, moons and an event's dust when the ground is drawn. */
const GROUND_ASIDE = 9_000;

/** Different per-object looks one planet may have (each is one more material). */
export const MAX_LOOKS = 8;

/** Seconds the action's finale lasts at the end of the poke show (K7). */
export const FINALE_SECONDS = 2.4;

/** The secret's keeper glints once every this many seconds of real time (K7). */
export const SECRET_HINT_EVERY = 20;

/** Different creature skins one planet may have (each is up to three more materials). */
export const MAX_SKINS = 6;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function roleColor(role: RoleSpec, palette: PlanetRecipe['palette']): string {
  return toHex(mix(parseHex(role.color), parseHex(palette[role.from]), role.follow));
}

/** Triangles of the meshes under `root`, plus what its markers will become. */
function countTriangles(root: Object3D): number {
  let t = 0;
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) {
      const g = m.geometry;
      t += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    }
    const mk = o.userData.mark as { kind: MarkKind; points: Vector3[] } | undefined;
    if (mk) t += MARKER_COST[mk.kind] * mk.points.length;
  });
  return t;
}

/**
 * Builds a planet. The recipe is validated first (a share link can carry anything), and every
 * object is counted as it is built: one that would take the planet over `TRIANGLE_BUDGET` is
 * left out, so no recipe, however it was made, can build a planet too heavy to draw.
 */
/** K7: one painted coat per creature kind and coat colour (null: the node is not a creature). */
function skinKey(n: PlanetNode): string | null {
  if (!n.family) return null;
  const coat = coatKey(n.family, n.params);
  return skinColors(n.family, coat) ? `${n.family}|${coat}` : null;
}

/** Builds a planet from a recipe (validated first). Objects that would go over the triangle budget are left out, so a hostile recipe cannot build a planet too heavy to draw. */
export async function buildPlanet(input: PlanetRecipe, opts: BuildOptions): Promise<BuiltPlanet> {
  const t0 = now();
  const { recipe, warnings } = validatePlanet(input);
  const R = HULL_RADIUS;
  const style = styleSpec(recipe.mix.style);
  const { palette, seed } = recipe;
  const objSize = opts.objectTexture ?? 512;
  const hullW = opts.hullTexture ?? 1024;

  // --- materials: the hull and one per role, painted in parallel.
  const painted = new Set<Material>();
  const own = new Set<Material>();
  const requests: MaterialRequest[] = [
    hullRequest(recipe, hullW),
    ...MATERIAL_ROLES.map((role) => ({
      key: role,
      object: true,
      repeat: [1, 1] as [number, number],
      paint: {
        material: style.roles[role].material,
        main: roleColor(style.roles[role], palette),
        accent: palette.accent,
        wear: recipe.body.wear * 0.8,
        // Object materials depend on colours only, so mixing again with the same palette
        // reuses the painter's cache.
        seed: hash32(`${style.id}:${role}`),
        width: objSize,
        height: objSize,
      },
    })),
  ];
  // Aborted while painting: free everything made so far and stop.
  const stopIfAborted = () => {
    if (!opts.signal?.aborted) return;
    for (const m of painted) {
      if (m instanceof MeshStandardMaterial) disposeMaterial(m);
      else m.dispose();
    }
    for (const m of own) m.dispose();
    throw opts.signal.reason ?? new Error('planedaro: build aborted');
  };
  const made = await Promise.all(requests.map((r) => opts.materials(r)));
  made.forEach((m) => painted.add(m));
  stopIfAborted();
  const [hullMat, ...roleMats] = made as [Material, ...Material[]];
  const mats = Object.fromEntries(MATERIAL_ROLES.map((r, i) => [r, roleMats[i]!])) as Record<
    MaterialRole,
    Material
  >;

  // --- per-object colour and material (the editor's colour and material buttons): the
  // object's main role gets its own painted material. At most MAX_LOOKS different looks, so a
  // recipe cannot ask for hundreds of materials (draw calls); further ones keep the style's.
  const lookKey = (n: PlanetNode) => {
    const role = n.family ? FAMILY_MAIN_ROLE[n.family] : undefined;
    if (!role || (!n.material && !n.colors.main)) return null;
    return `${role}|${n.material ?? style.roles[role].material}|${n.colors.main ?? roleColor(style.roles[role], palette)}`;
  };
  const looks = new Map<string, Material>();
  {
    const wanted: string[] = [];
    for (const n of recipe.nodes) {
      const k = lookKey(n);
      if (k && !wanted.includes(k) && wanted.length < MAX_LOOKS) wanted.push(k);
    }
    const madeLooks = await Promise.all(
      wanted.map((k) => {
        const [role, material, color] = k.split('|') as [MaterialRole, string, string];
        return opts.materials({
          key: role,
          object: true,
          repeat: [1, 1],
          paint: {
            material,
            main: color,
            accent: palette.accent,
            wear: recipe.body.wear * 0.8,
            seed: hash32(`${style.id}:${role}`),
            width: objSize,
            height: objSize,
          },
        });
      }),
    );
    wanted.forEach((k, i) => {
      looks.set(k, madeLooks[i]!);
      painted.add(madeLooks[i]!);
    });
    stopIfAborted();
  }

  // --- creature skins (K7): one painted coat per creature kind and coat colour
  const skins = new Map<string, NonNullable<FamilyContext['skin']>>();
  {
    const wanted: string[] = [];
    for (const n of recipe.nodes) {
      const k = skinKey(n);
      if (k && !wanted.includes(k) && wanted.length < MAX_SKINS) wanted.push(k);
    }
    const figurine = FIGURINE[style.id] ?? style.figurine ?? 'canvas-cloth';
    const furs = await Promise.all(
      wanted.map((k) => {
        const [family, coat] = k.split('|') as [string, string];
        return opts.materials({
          key: `skin:${family}`,
          object: true,
          repeat: [1, 1],
          paint: {
            material: figurine,
            main: skinColors(family, coat)!.fur,
            accent: palette.accent,
            wear: 0,
            seed: hash32(`${style.id}:skin`),
            width: objSize / 2,
            height: objSize / 2,
          },
        });
      }),
    );
    wanted.forEach((k, i) => {
      const [family, coat] = k.split('|') as [string, string];
      const col = skinColors(family, coat)!;
      const belly = plainSkin(col.belly, style.id);
      const accent = plainSkin(col.accent, style.id);
      painted.add(furs[i]!);
      own.add(belly);
      own.add(accent);
      skins.set(k, { fur: furs[i]!, belly, accent });
    });
    stopIfAborted();
  }
  const clearGlass = recipe.nodes.some((n) => n.family !== undefined && CLEAR_GLASS_FAMILIES.has(n.family))
    ? clearGlassMaterial()
    : undefined;
  if (clearGlass) own.add(clearGlass);

  const glass = glowMaterial(style.light, style.form.glass.day, style.form.glass.night);
  const darkGlass = new MeshStandardMaterial({ color: '#1d2433', roughness: 0.15, metalness: 0.2 });
  const face = new MeshStandardMaterial({ color: '#efe6d0', roughness: 0.6, emissive: '#ffd89a' });
  face.emissiveIntensity = 0;
  face.userData.nightGlow = { day: 0, night: 0.85 };
  const ink = new MeshStandardMaterial({ color: '#211b16', roughness: 0.5, metalness: 0.3 });
  const outline = style.form.outline > 0 ? outlineMaterial(style) : undefined;
  for (const m of [glass, darkGlass, face, ink, outline]) if (m) own.add(m);

  // --- hull
  const root = new Group();
  root.name = 'planet';
  // The style may draw the hull with fewer, flat facets (a folded-paper or cut-crystal ball).
  const segs = Math.min(
    128,
    Math.max(16, Math.round(Math.min(opts.hullSegments ?? 128, style.hull.segments))),
  );
  // 0.4: what everything stands on. A planet with a form or terrain draws its ground further down,
  // when it is known how many triangles the objects leave for it.
  const surface = makeSurface(recipe);
  let hullGeo: BufferGeometry = surface.round
    ? new SphereGeometry(R, segs, Math.round(segs / 2))
    : new BufferGeometry();
  if (surface.round && style.hull.shading === 'flat') {
    const flatGeo = hullGeo.toNonIndexed();
    hullGeo.dispose();
    flatGeo.computeVertexNormals();
    hullGeo = flatGeo;
  }
  let hull: Mesh = new Mesh(hullGeo, hullMat);
  hull.name = 'hull';
  if (surface.round) root.add(hull);
  let spent = surface.round ? countTriangles(hull) : HULL_COST;
  let overBudget = 0;

  // --- objects: each surface object with everything in its slots is one tree
  const nodes = recipe.nodes;
  const indexOf = new Map(nodes.map((n, i) => [n.id, i]));
  const misfits = misfitSlotChildren(nodes);
  // K14: objects under an accessory are not built (with what sits in their slots), nor are
  // connectors ending at one.
  const wearing = recipe.accessories ?? [];
  const covered = new Set<string>();
  if (wearing.length) {
    for (const n of nodes)
      if (n.at && wearing.some((a) => accessoryCovers(a, new Vector3(...toVec(n.at![0], n.at![1])))))
        covered.add(n.id);
    for (const n of nodes)
      if (n.link && (covered.has(n.link[0]) || covered.has(n.link[1]))) covered.add(n.id);
  }
  const coveredTree = new Set<number>();
  const showNodes = new Set(recipe.show.map((c) => c.node));
  const isAnimated = (n: PlanetNode) =>
    showNodes.has(n.id) ||
    n.motion.some((m) => (PLAYED_MOTIONS as readonly string[]).includes(m)) ||
    // Creatures (K7) are always posed: they walk, breathe and sleep.
    (n.family !== undefined && familySpec(n.family)?.creature !== undefined);
  /** Height of every placed object (local, scaled): where birds perch. */
  const heights = new Map<string, number>();
  const nodeObj = new Map<number, Object3D>();
  const builtIds = new Set<number>();
  const lostIds = new Set<number>();

  const site = new Group();
  site.name = 'site';
  root.add(site);
  // Trees with something moving are posed every frame and drawn batched (see below); they
  // live outside the scene, only their matrices are used.
  const animRoot = new Group();
  animRoot.name = 'moving';

  const ctxFor = (node: PlanetNode, ends?: [Vector3, Vector3]): FamilyContext => ({
    mats: (() => {
      const k = lookKey(node);
      const look = k ? looks.get(k) : undefined;
      return look ? { ...mats, [FAMILY_MAIN_ROLE[node.family!]!]: look } : mats;
    })(),
    glass,
    darkGlass,
    face,
    ink,
    style,
    rng: makeRng(subSeed(seed, `node:${node.id}`)),
    radius: R,
    ...(surface.round ? {} : { ground: surface }),
    node,
    ends,
    skin: (() => {
      const k = skinKey(node);
      // Past MAX_SKINS a creature borrows the first skin of its own kind, else the defaults.
      return k
        ? (skins.get(k) ?? [...skins].find(([key]) => key.startsWith(`${node.family}|`))?.[1])
        : undefined;
    })(),
    clearGlass,
  });

  /** Builds a node and, in its own frame, what sits in its slots. Null when it cannot be built. */
  const buildNode = (node: PlanetNode, track: boolean): Object3D | null => {
    const spec = node.family ? familySpec(node.family) : undefined;
    const build = node.family ? familyBuilder(node.family) : undefined;
    if (!spec || !build || (spec.span && !node.link)) return null;
    let ends: [Vector3, Vector3] | undefined;
    if (spec.span) {
      const e = connectorEnds(nodes, node.link!);
      if (!e) return null;
      ends = [new Vector3(...e.s), new Vector3(...e.e)];
    }
    const p = readParams(spec, node.params);
    const obj = build(p, ctxFor(node, ends));
    applyForm(obj, style, outline, { cost: spec.cost(p), reach: spec.span ? Infinity : spec.footprint(p) });
    obj.name = `${node.family}:${node.id}`;
    const idx = indexOf.get(node.id)!;
    obj.userData.node = idx;
    // Motions the recipe did not ask for are switched off (and the parts can be baked).
    const spins = node.motion.includes('spin');
    const steams = node.motion.includes('steam');
    const drop: Object3D[] = [];
    obj.traverse((o) => {
      if (o.userData.spin && !spins) {
        delete o.userData.spin;
        o.userData.moving = false;
      }
      if (o.userData.mark?.kind === 'steam' && !steams) drop.push(o);
    });
    for (const o of drop) o.removeFromParent();
    if (track) nodeObj.set(idx, obj);
    const specs = slotsOf(node);
    for (const key of Object.keys(node.slots)) {
      const slot = specs.find((x) => x.name === key);
      (node.slots[key] ?? []).forEach((cid, i) => {
        const child = nodes[indexOf.get(cid) ?? -1];
        if (!slot || !child || misfits.has(cid)) return;
        const c = buildNode(child, track);
        if (!c) return;
        c.position.set(...slotPosition(slot, i));
        c.rotation.set(0, (slot.turn ?? 0) + child.rot * Math.PI * 2, 0);
        c.scale.setScalar(child.scale);
        obj.add(c);
      });
    }
    return obj;
  };

  for (const node of nodes) {
    if (!node.at && !node.link) continue; // in a slot: built with its parent
    if (covered.has(node.id)) {
      const hide = (n: PlanetNode) => {
        coveredTree.add(indexOf.get(n.id)!);
        for (const ids of Object.values(n.slots))
          for (const cid of ids) {
            const c = nodes[indexOf.get(cid) ?? -1];
            if (c && !misfits.has(cid) && !coveredTree.has(indexOf.get(cid)!)) hide(c);
          }
      };
      hide(node);
      continue;
    }
    const obj = buildNode(node, true);
    if (!obj) continue;
    const spec = familySpec(node.family!)!;
    if (!spec.span) {
      heights.set(node.id, new Box3().setFromObject(obj).max.y * node.scale);
      const p = readParams(spec, node.params);
      standOn(obj, surface, node.at!, node.rot, spec.footprint(p) * node.scale, node.scale);
    }
    const ids = treeIds(obj);
    const cost = countTriangles(obj);
    if (spent + cost > TRIANGLE_BUDGET) {
      // Shared materials stay; only this tree's own geometry goes.
      obj.traverse((o) => (o as Mesh).geometry?.dispose());
      for (const i of ids) {
        lostIds.add(i);
        nodeObj.delete(i);
      }
      overBudget++;
      continue;
    }
    spent += cost;
    for (const i of ids) builtIds.add(i);
    (ids.some((i) => isAnimated(nodes[i]!)) ? animRoot : site).add(obj);
  }
  const built = builtIds.size;
  const skipped = nodes.length - built - lostIds.size - coveredTree.size;
  // Only nodes in moving trees need their object later.
  for (const [i, o] of nodeObj) if (!isUnder(o, animRoot)) nodeObj.delete(i);

  // --- K14: accessories the whole planet wears; they rest on what stands under them.
  const worn: string[] = [];
  let accessoryReach = 0;
  if (recipe.accessories?.length) {
    const paints = new Map<string, Material>();
    const glassFor = recipe.accessories.some((a) => a.kind === 'glasses') ? clearGlassMaterial() : null;
    if (glassFor) own.add(glassFor);
    const actx: AccessoryContext = {
      R,
      mats,
      paint(color) {
        let m = paints.get(color);
        if (!m) {
          m = plainSkin(color, style.id);
          m.name = 'accessory';
          own.add(m);
          paints.set(color, m);
        }
        return m;
      },
      glass: glassFor ?? darkGlass,
    };
    const wear = new Group();
    wear.name = 'accessories';
    for (const a of recipe.accessories) {
      const b = buildAccessory(a, actx);
      if (!b) continue;
      const grown = fitAccessory(b.object, a.kind, surface);
      applyForm(b.object, style, outline, { cost: b.triangles * 2 });
      const cost = countTriangles(b.object);
      if (spent + cost > TRIANGLE_BUDGET) {
        b.object.traverse((o) => (o as Mesh).geometry?.dispose());
        overBudget++;
        continue;
      }
      spent += cost;
      wear.add(b.object);
      worn.push(a.kind);
      accessoryReach = Math.max(accessoryReach, b.reach * grown);
    }
    site.add(wear);
  }

  // --- gather markers into planet space; markers on moving trees are followed every frame
  animRoot.updateMatrixWorld(true);
  const marks: Record<MarkKind, Vector3[]> = { rivet: [], light: [], steam: [] };
  const owners: Record<MarkKind, number[]> = { rivet: [], light: [], steam: [] };
  const follow: { kind: MarkKind; i: number; o: Object3D; local: Vector3 }[] = [];
  const staticMarkers: Object3D[] = [];
  for (const tree of [site, animRoot]) {
    tree.traverse((o) => {
      const m = o.userData.mark as { kind: MarkKind; points: Vector3[] } | undefined;
      if (!m) return;
      const owner = ownerOf(o);
      for (const pt of m.points) {
        if (tree === animRoot) follow.push({ kind: m.kind, i: marks[m.kind].length, o, local: pt.clone() });
        marks[m.kind].push(pt.clone().applyMatrix4(o.matrixWorld));
        owners[m.kind].push(owner);
      }
      if (tree === site) staticMarkers.push(o);
    });
  }
  for (const o of staticMarkers) o.removeFromParent();

  // --- spinning parts (clock hands, gears) and the rest pose of every moving node
  const spinners: { o: Object3D; axis: 'x' | 'y' | 'z'; speed: number; base: number }[] = [];
  animRoot.traverse((o) => {
    const sp = o.userData.spin as { axis: 'x' | 'y' | 'z'; speed: number } | undefined;
    if (sp) spinners.push({ o, ...sp, base: o.rotation[sp.axis] });
  });
  const ownSpin = new Set(spinners.map((x) => ownerOf(x.o)));
  const posed = [...nodeObj].map(([i, o]) => ({
    i,
    o,
    node: nodes[i]!,
    phase: (hash32(`phase:${nodes[i]!.id}`) % 1000) / 1000,
    position: o.position.clone(),
    quaternion: o.quaternion.clone(),
    scale: o.scale.clone(),
    cues: recipe.show.filter((c) => c.node === nodes[i]!.id),
  }));

  // --- creatures (K7): routes worked out from the recipe, posed with everything else
  const creatures = makeCreatures(posed, nodes, heights, [...showNodes], seed, surface);
  const creatureAt = new Map(creatures.map((c) => [c.node.id, c]));

  // --- bake static trees; every baked triangle remembers its node (for picking)
  const before = new Set<BufferGeometry>();
  site.traverse((o) => {
    if ((o as Mesh).isMesh) before.add((o as Mesh).geometry);
  });
  const bakeStats = bake(site, { tag: (m) => ownerOf(m) });
  const after = new Set<BufferGeometry>();
  site.traverse((o) => {
    if ((o as Mesh).isMesh) after.add((o as Mesh).geometry);
  });
  for (const g of before) if (!after.has(g)) g.dispose();

  // --- moving trees: one BatchedMesh per material, one instance per part
  const parts: { batch: BatchedMesh; id: number; mesh: Mesh; node: number }[] = [];
  const batches: BatchedMesh[] = [];
  {
    const byMat = new Map<Material, Mesh[]>();
    animRoot.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const list = byMat.get(m.material) ?? [];
      list.push(m);
      byMat.set(m.material, list);
    });
    for (const [mat, meshes] of byMat) {
      const names = ['position', 'normal', 'uv', 'color'].filter((n) =>
        meshes.every((m) => m.geometry.getAttribute(n)),
      );
      const geos = new Map<BufferGeometry, BufferGeometry>();
      for (const m of meshes) {
        if (geos.has(m.geometry)) continue;
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const a of Object.keys(g.attributes)) if (!names.includes(a)) g.deleteAttribute(a);
        g.clearGroups();
        geos.set(m.geometry, g);
      }
      let verts = 0;
      for (const g of geos.values()) verts += g.getAttribute('position').count;
      const batch = new BatchedMesh(meshes.length, verts, 0, mat);
      batch.name = 'moving';
      batch.sortObjects = false;
      batch.perObjectFrustumCulled = false;
      const gid = new Map<BufferGeometry, number>();
      for (const [src, g] of geos) gid.set(src, batch.addGeometry(g));
      for (const m of meshes) {
        const id = batch.addInstance(gid.get(m.geometry)!);
        batch.setMatrixAt(id, m.matrixWorld);
        parts.push({ batch, id, mesh: m, node: ownerOf(m) });
      }
      for (const g of geos.values()) g.dispose();
      root.add(batch);
      batches.push(batch);
    }
    // The batches hold copies; the source parts keep only their place in the moving trees.
    const srcGeos = new Set<BufferGeometry>();
    animRoot.traverse((o) => {
      if ((o as Mesh).isMesh) srcGeos.add((o as Mesh).geometry);
    });
    for (const g of srcGeos) g.dispose();
  }

  // --- 0.4: the ground of a planet with a form or terrain, as fine as the triangles left allow.
  let ground: Ground | null = null;
  const plumes: Vector3[] = [];
  if (!surface.round) {
    const others = recipe.paths?.length ? pathTriangles(nodes, recipe.paths) * 2 : 0;
    const left = TRIANGLE_BUDGET - spent - others - GROUND_ASIDE;
    ground = buildGround(recipe, surface, hullMat, {
      triangles: Math.max(GROUND_TRIANGLES[0], Math.min(GROUND_TRIANGLES[1], HULL_COST + left)),
      flat: style.hull.shading === 'flat',
    });
    hullGeo.dispose();
    hull = ground.land;
    root.add(hull);
    if (ground.sea) root.add(ground.sea);
    if (ground.lava) root.add(ground.lava);
    // An open volcano smokes.
    for (const k of surface.craters)
      for (let i = 0; i < 3; i++) {
        const v = offset(k.v, k.r * 0.5, (i / 3) * Math.PI * 2);
        plumes.push(new Vector3(...v).multiplyScalar(surface.form(v) + k.h));
      }
    spent += ground.triangles - HULL_COST;
  }

  // --- K12c: roads, trails and rivers (two merged meshes); road lamps join the night lights.
  let ways: BuiltPaths | null = null;
  if (recipe.paths?.length) {
    const built = buildPaths(recipe, {
      hullSegments: segs,
      flat: style.hull.shading === 'flat',
      surface,
      ...(ground ? { drawn: (v) => ground.drawn(v) } : {}),
    });
    if (built && spent + built.triangles <= TRIANGLE_BUDGET) {
      ways = built;
      root.add(ways.object);
      spent += ways.triangles;
      marks.light.push(...ways.lamps);
    } else if (built) {
      built.dispose();
      overBudget += recipe.paths.length;
    }
  }

  // --- craft pass: one instanced mesh per marker kind
  const rng = makeRng(subSeed(seed, 'craft'));
  let rivets: InstancedMesh | null = null;
  const rivetBase: Matrix4[] = [];
  if (marks.rivet.length) {
    rivets = instances(new IcosahedronGeometry(0.0034, 0), mats.trim, marks.rivet, {
      rng,
      scaleJitter: 0.1,
      colorJitter: 0.15,
    });
    rivets.name = 'rivets';
    for (let i = 0; i < marks.rivet.length; i++) {
      const m = new Matrix4();
      rivets.getMatrixAt(i, m);
      rivetBase.push(m);
    }
    root.add(rivets);
  }
  let lights: Bulbs | null = null;
  if (marks.light.length) {
    lights = bulbs(marks.light, style.light, 0.0045, 0.05);
    lights.object.name = 'lights';
    root.add(lights.object);
  }
  let steam: Steam | null = null;
  if (marks.steam.length) {
    steam = steamVents(marks.steam, 4, 0.011, style.motion.steam);
    steam.object.name = 'steam';
    root.add(steam.object);
  }
  let plume: Steam | null = null;
  if (plumes.length) {
    plume = steamVents(plumes, 5, 0.022, style.motion.steam * 0.5, 0.24);
    plume.object.name = 'plume';
    root.add(plume.object);
  }
  // --- K7: finale, particles, rain, fireworks, the secret's hint, and the air
  // K15: the event plays first; the show's cues and its finale follow it.
  const calm = opts.calmEvents === true;
  const eventLength = eventSeconds(recipe.event, calm);
  const lastCue = recipe.show.length ? Math.max(...recipe.show.map((c) => c.t)) : 0;
  const finaleStart = eventLength + lastCue + ACTION_SECONDS;
  const hasFinale = recipe.show.length > 0 && ACTION_PARTICLES[recipe.mix.action] !== undefined;
  const surfaceTop = (id: string) => {
    const n = nodes[indexOf.get(id) ?? -1];
    if (!n?.at) return null;
    const v = toVec(n.at[0], n.at[1]);
    const tall = (heights.get(id) ?? 0) * 0.9;
    if (!surface.round)
      return {
        up: new Vector3(...surface.up(v)),
        at: new Vector3(...surface.point(v, tall)),
        ground: new Vector3(...surface.point(v)),
      };
    const up = new Vector3(...v);
    return { up, at: up.clone().multiplyScalar(R + tall), ground: up.clone().multiplyScalar(R) };
  };
  const heroFamily = topicRule(recipe.mix.topic).hero.family;
  const target =
    nodes.find((n) => n.family === heroFamily && n.at && builtIds.has(indexOf.get(n.id)!))?.id ??
    recipe.show[recipe.show.length - 1]?.node;
  const emitters: Emitter[] = [];
  if (hasFinale && target) {
    const top = surfaceTop(target);
    const kind = ACTION_PARTICLES[recipe.mix.action]!;
    if (top)
      emitters.push({
        kind,
        at: top.at,
        up: top.up,
        clock: 'show',
        start: finaleStart,
        duration: FINALE_SECONDS * 0.8,
        count: kind === 'ring' ? 5 : 32,
        size: 1.6,
        seed: hash32(`${seed}:finale`),
      });
  }
  // Looping motions that are particles (they were in the catalogue before K7, unplayed).
  for (const n of nodes) {
    if (!n.at || !builtIds.has(indexOf.get(n.id)!)) continue;
    for (const mo of ['smoke', 'sparkle'] as const) {
      if (!n.motion.includes(mo)) continue;
      const top = surfaceTop(n.id)!;
      emitters.push({
        kind: mo,
        at: top.at,
        up: top.up,
        clock: 'planet',
        start: 0,
        duration: Infinity,
        count: 8,
        seed: hash32(`${n.id}:${mo}`),
      });
    }
  }
  if (recipe.mix.mood === 'rainy')
    emitters.push({
      kind: 'rain',
      at: new Vector3(0, surface.max, 0),
      up: new Vector3(0, 1, 0),
      clock: 'planet',
      start: 0,
      duration: Infinity,
      count: 280,
      seed: hash32(`${seed}:rain`),
    });
  if (recipe.mix.mood === 'festive') {
    const up = new Vector3(...toVec(0, 0.72));
    emitters.push({
      kind: 'firework',
      at: up.clone().multiplyScalar(surface.top([up.x, up.y, up.z])),
      up,
      clock: 'planet',
      start: 0,
      duration: Infinity,
      count: 120,
      colors: [palette.accent, palette.main, '#ffd166', '#ffffff', '#4cc9f0'],
      seed: hash32(`${seed}:fireworks`),
    });
  }
  // K15: dust as the objects break loose (shatter) or as the ground shakes (quake).
  const eventRoots = nodes.filter((n) => n.at && !n.link && builtIds.has(indexOf.get(n.id)!));
  if (!calm && (recipe.event === 'quake' || recipe.event === 'shatter')) {
    const quake = recipe.event === 'quake';
    for (const n of eventRoots.slice(0, 6)) {
      const top = surfaceTop(n.id)!;
      emitters.push({
        kind: quake ? 'smoke' : 'puff',
        at: top.ground,
        up: top.up,
        clock: 'show',
        start: quake ? 0.25 : 0.12,
        duration: quake ? 1.4 : 0.35,
        count: quake ? 5 : 4,
        size: 0.8,
        seed: hash32(`${seed}:event:${n.id}`),
      });
    }
  }
  const keeper = secretKeeper(
    nodes.filter((n) => builtIds.has(indexOf.get(n.id)!)),
    recipe.mix.secret,
    seed,
  );
  let secretFound = opts.secretFound === true || keeper === null;
  if (!secretFound && keeper) {
    const top = surfaceTop(keeper);
    if (top)
      emitters.push({
        kind: 'sparkle',
        at: top.at,
        up: top.up,
        clock: 'real',
        start: 3,
        duration: Infinity,
        period: SECRET_HINT_EVERY,
        count: 5,
        size: 0.7,
        seed: hash32(`${seed}:hint`),
      });
  }
  const particles: Particles | null = emitters.length || keeper ? makeParticles(emitters) : null;
  if (particles) root.add(particles.object);
  const air = makeAir(
    recipe.atmosphere,
    R,
    palette.accent,
    seed,
    Math.max(0, TRIANGLE_BUDGET - spent),
    surface,
  );
  if (air) {
    root.add(air.object);
    spent += air.triangles;
  }
  // K9: rings and moons (left out as a whole when they would break the triangle budget).
  let orbiters = makeOrbiters(recipe.rings, recipe.moons, R, palette, seed, recipe.name);
  if (orbiters && spent + orbiters.triangles > TRIANGLE_BUDGET) {
    overBudget += recipe.rings.length + recipe.moons.length;
    orbiters.dispose();
    orbiters = null;
  }
  // A body that bulges or carries mountains wears its rings and moons further out.
  const orbitScale = surface.round ? 1 : Math.max(1, surface.max / (1.3 * R));
  if (orbiters) {
    orbiters.object.scale.setScalar(orbitScale);
    root.add(orbiters.object);
    spent += orbiters.triangles;
  }

  // Materials made inside the craft helpers (bulb glow, halo, steam) are ours to free too.
  root.traverse((o) => {
    const m = (o as Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) if (!painted.has(x)) own.add(x);
  });

  // --- time: looping motion on the planet clock, the poke show on its own clock
  const speed = tempoSpeed(recipe.mix.tempo);
  const animated =
    ways?.flowing === true ||
    orbiters?.animated === true ||
    (recipe.atmosphere.aurora ?? 0) > 0 ||
    spinners.length > 0 ||
    steam !== null ||
    plume !== null ||
    creatures.length > 0 ||
    posed.some((x) => x.node.motion.length > 0);
  // K7: the show ends with the action's finale (particles at the target, creatures cheer).
  const showLength = recipe.show.length ? finaleStart + (hasFinale ? FINALE_SECONDS : 0) : eventLength;
  let scene: { s: SecretScene; at: number } | null = null;
  /** Opens the secret (once). */
  const reveal = () => {
    if (secretFound || !keeper) return false;
    const top = surfaceTop(keeper);
    if (!top) return false;
    secretFound = true;
    const s = makeSecretScene(
      recipe.mix.secret,
      top.ground,
      top.up,
      heights.get(keeper) ?? 0.02,
      hash32(`${seed}:secret`),
    );
    root.add(s.object);
    for (const e of s.emitters(tapClock)) particles?.add(e);
    scene = { s, at: tapClock };
    s.update(0);
    opts.onSecret?.(recipe.mix.secret);
    return true;
  };
  /** Real-time things that need frames: a playing secret, the hint's glint. */
  const realBusy = () =>
    scene !== null ||
    (!secretFound && keeper !== null && tapClock > 3 && (tapClock - 3) % SECRET_HINT_EVERY < 2);
  let clock = 0;
  let tapClock = 0;
  let showT = -1; // < 0: no show running
  let hidden = new Set<number>();
  const pose = restPose();
  const up = new Vector3();
  const q = new Quaternion();
  const e = new Euler();
  const zero = new Matrix4().makeScale(0, 0, 0);
  const tmp = new Vector3();

  /** Poses every moving node for the current clocks and pushes the matrices to the batches. */
  const applyPoses = () => {
    orbiters?.update(clock);
    for (const s of spinners) s.o.rotation[s.axis] = s.base + s.speed * clock;
    for (const x of posed) {
      Object.assign(pose, restPose());
      addMotion(x.node.motion, clock, x.phase, ownSpin.has(x.i), pose);
      if (showT >= 0) for (const c of x.cues) addAction(c.do, actionU(showT - eventLength, c.t), pose);
      up.set(0, 1, 0).applyQuaternion(x.quaternion);
      x.o.position.copy(x.position).addScaledVector(up, pose.lift * x.scale.y);
      if (pose.sideX !== 0 || pose.sideZ !== 0)
        x.o.position.add(
          tmp.set(pose.sideX * x.scale.x, 0, pose.sideZ * x.scale.z).applyQuaternion(x.quaternion),
        );
      e.set(pose.tiltX, pose.turn, pose.tiltZ, 'YXZ');
      x.o.quaternion.copy(x.quaternion).multiply(q.setFromEuler(e));
      x.o.scale.copy(x.scale).multiplyScalar(pose.scale);
      x.o.scale.y *= pose.squash;
    }
    if (creatures.length) {
      const cheer =
        hasFinale && showT >= finaleStart ? Math.min(1, (showT - finaleStart) / FINALE_SECONDS) : 0;
      poseCreatures(creatures, clock, cheer, tapClock);
    }
    // K15: the event moves whole object trees (their roots) on top of their own poses.
    if (rig && showT >= 0 && showT < eventLength)
      for (const x of posed) if (x.node.at) rig.movePosed(pieceOf(x.i), showT, x.o);
    animRoot.updateMatrixWorld(true);
    for (const pt of parts) pt.batch.setMatrixAt(pt.id, pt.mesh.matrixWorld);
    for (const f of follow) {
      const v = marks[f.kind][f.i]!;
      v.copy(tmp.copy(f.local).applyMatrix4(f.o.matrixWorld));
      if (f.kind === 'rivet' && rivets && !hidden.has(owners.rivet[f.i]!))
        rivets.setMatrixAt(f.i, rivetBase[f.i]!.clone().setPosition(v));
    }
    if (rivets && follow.length) rivets.instanceMatrix.needsUpdate = true;
    if (follow.some((f) => f.kind === 'light')) lights?.refresh(hiddenMarks('light'));
  };

  const hiddenMarks = (kind: MarkKind) => {
    const out = new Set<number>();
    owners[kind].forEach((o, i) => {
      if (hidden.has(o)) out.add(i);
    });
    return out;
  };

  // Static triangles of hidden nodes are folded to a point (kept positions restore them).
  const baked: { mesh: Mesh; tag: Float32Array; rest: Float32Array }[] = [];
  site.traverse((o) => {
    const m = o as Mesh;
    const tag = m.isMesh ? m.geometry.getAttribute('tag') : undefined;
    if (tag) baked.push({ mesh: m, tag: tag.array as Float32Array, rest: new Float32Array(0) });
  });

  // --- K15: the event rig (pieces = object trees standing on the surface)
  const parentOf = new Map<string, string>();
  for (const n of nodes)
    for (const list of Object.values(n.slots)) for (const c of list) parentOf.set(c, n.id);
  const pieceIndex = new Map<string, number>();
  const pieces: EventPiece[] = [];
  for (const n of eventRoots) {
    const up = new Vector3(...toVec(n.at![0], n.at![1]));
    pieceIndex.set(n.id, pieces.length);
    const pivot = surface.round
      ? up.clone().multiplyScalar(R)
      : new Vector3(...surface.point(toVec(n.at![0], n.at![1])));
    if (!surface.round) up.set(...surface.up(toVec(n.at![0], n.at![1])));
    pieces.push({ pivot, up, seed: hash32(`${seed}:piece:${n.id}`) });
  }
  const pieceCache = new Map<number, number>();
  /** The piece a node moves with: the tree it stands in (-1: a connector or nothing). */
  const pieceOf = (i: number): number => {
    let p = pieceCache.get(i);
    if (p !== undefined) return p;
    let id = nodes[i]?.id;
    for (let d = 0; id !== undefined && !pieceIndex.has(id) && d <= LIMITS.stackDepth + 1; d++)
      id = parentOf.get(id);
    p = id !== undefined ? (pieceIndex.get(id) ?? -1) : -1;
    pieceCache.set(i, p);
    return p;
  };
  const followed = { rivet: new Set<number>(), light: new Set<number>() };
  for (const f of follow) if (f.kind !== 'steam') followed[f.kind].add(f.i);
  const staticMarks = (kind: 'rivet' | 'light') => {
    const points: Vector3[] = [];
    const ownersOf: number[] = [];
    owners[kind].forEach((o, i) => {
      if (followed[kind].has(i)) return;
      points.push(marks[kind][i]!);
      ownersOf.push(o);
    });
    return { points, owners: ownersOf };
  };
  let rig: EventRig | null = null;
  if (eventLength > 0) {
    const make = (calmRig: boolean) =>
      makeEventRig({
        kind: recipe.event!,
        calm: calmRig,
        radius: R,
        seed,
        body: root.children.filter((o) => o !== orbiters?.object),
        orbit: orbiters?.object ?? null,
        baked,
        pieceOf,
        pieces,
        hidden: (i) => hidden.has(i),
        marks: [staticMarks('rivet'), staticMarks('light')],
        colors: [palette.main, palette.accent, ...palette.extra],
      });
    rig = make(calm);
    // The dust cloud counts against the triangle budget; past it the planet breathes calmly.
    if (spent + rig.triangles > TRIANGLE_BUDGET) {
      rig.dispose();
      rig = make(true);
      overBudget++;
    }
    if (rig.object) root.add(rig.object);
    spent += rig.triangles;
  }
  // K15b: the mood's own night and the night of this moment (an event may move it).
  let baseNight = 0;
  let nightNow = 0;
  let steamHidden = false;
  /** Poses the event for the show moment; markers that moved are pushed to their instances. */
  const applyEvent = () => {
    if (!rig) return false;
    const t = showT >= 0 && showT < eventLength ? showT : -1;
    const moved = rig.apply(t, baseNight);
    const night = eventNight(rig.kind, t, baseNight, rig.length !== eventSeconds(rig.kind));
    if (night !== nightNow) {
      nightNow = night;
      applyNight(root, night);
    }
    // Steam vents stay where they are: hide them while the objects move (not in a quake).
    const hideSteam = t >= 0 && STEAM_MOVES.has(rig.kind) && !calm;
    if (steam && hideSteam !== steamHidden) {
      steamHidden = hideSteam;
      steam.update(0, hideSteam ? new Set(owners.steam.map((_, i) => i)) : hiddenMarks('steam'));
    }
    if (!moved) return false;
    if (rivets) {
      const rv = rivets;
      owners.rivet.forEach((o, i) => {
        if (followed.rivet.has(i)) return;
        if (hidden.has(o)) rv.setMatrixAt(i, zero);
        else rv.setMatrixAt(i, rivetBase[i]!.clone().setPosition(marks.rivet[i]!));
      });
      rv.instanceMatrix.needsUpdate = true;
    }
    lights?.refresh(hiddenMarks('light'));
    return true;
  };

  // The first frame already shows moment 0, so a still planet and a seek to 0 look the same.
  if (posed.length + spinners.length) applyPoses();
  particles?.update(0, -1, 0);

  const picker = makePicker(
    baked.map((b) => b.mesh),
    parts,
    hull,
    surface.round ? undefined : surface,
  );
  let disposed = false;
  const ghosts = new Set<Object3D>();

  return {
    object: root,
    animated,
    showLength,
    eventLength,
    get night() {
      return nightNow;
    },
    get showing() {
      return showT >= 0;
    },
    get clock() {
      return clock;
    },
    update(dt, camera, playing, showDt = dt) {
      lights?.update(camera);
      air?.update(clock, camera);
      let moved = false;
      if (playing && animated) {
        clock += dt * speed;
        steam?.update(dt * speed);
        plume?.update(dt * speed);
        ways?.update(dt * speed);
        moved = true;
      }
      if (showT >= 0) {
        showT += Math.max(0, showDt);
        if (showT > showLength) showT = -1;
        moved = true;
      }
      if (applyEvent()) moved = true;
      if (rig?.facing && camera && rig.object?.visible) faceCamera(rig.object, root, camera);
      tapClock += Math.max(0, showDt);
      if (creatures.some((c) => tapClock - c.tapped < 1)) moved = true;
      if (realBusy()) moved = true;
      if (moved && posed.length + spinners.length) applyPoses();
      else if (moved) orbiters?.update(clock);
      if (moved) {
        particles?.update(clock, showT, tapClock);
        air?.update(clock);
        if (scene && !scene.s.update(tapClock - scene.at)) {
          scene.s.object.removeFromParent();
          scene.s.dispose();
          scene = null;
        }
      }
      return moved;
    },
    surface,
    creatures: creatures.map((c) => c.node.id),
    reach: Math.max(
      // The town stands near the crown; mountains may rise anywhere.
      surface.round
        ? REACH_BASE * R
        : Math.max(surface.form([0, 1, 0]) + (REACH_BASE - 1) * R, surface.max + 0.09),
      // K14: a tall hat reaches above the planet; most of it stays in the picture.
      accessoryReach * 0.9,
      ...(orbiters
        ? [
            ...recipe.rings.map((g) => g.outer * R * orbitScale),
            // Moons swing in front of and behind the planet: frame most of their orbit, not all.
            ...recipe.moons.map((m) => 0.72 * (m.dist + m.size) * R * orbitScale),
          ]
        : []),
    ),
    accessories: worn,
    locate(id, out = new Vector3()) {
      const i = indexOf.get(id);
      const moving = i === undefined ? undefined : posed.find((x) => x.i === i);
      if (moving) {
        // Moving trees live outside the scene; their world matrix is in planet space.
        moving.o.updateWorldMatrix(true, false);
        return out.setFromMatrixPosition(moving.o.matrixWorld);
      }
      const node = i === undefined ? undefined : nodes[i];
      if (!node?.at) return null;
      if (!surface.round) return out.set(...surface.point(toVec(node.at[0], node.at[1])));
      return surfacePoint(node.at[0], node.at[1], R, out);
    },
    tap(id) {
      const c = creatureAt.get(id);
      if (c) {
        // Taps run on their own real-time clock, so a still planet hops too.
        tapCreature(c, tapClock);
        return 'creature';
      }
      if (id === keeper && reveal()) return 'secret';
      return null;
    },
    secretKeeper: keeper,
    finaleAt: hasFinale ? finaleStart : -1,
    get secretFound() {
      return secretFound;
    },
    revealSecret: () => reveal(),
    poke() {
      if (!showLength) return 0;
      showT = 0;
      return showLength;
    },
    seek(t) {
      if (t.clock !== undefined) clock = Math.max(0, t.clock);
      if (t.show !== undefined) showT = t.show < 0 ? -1 : Math.min(showLength, t.show);
      applyPoses();
      applyEvent();
      particles?.update(clock, showT, tapClock);
      air?.update(clock);
    },
    pick(raycaster) {
      const hit = picker.pick(raycaster, hidden);
      const n = hit ? nodes[hit.node] : undefined;
      return n && hit ? { id: n.id, point: hit.point } : null;
    },
    hide(ids) {
      const set = new Set<number>();
      for (const id of ids ?? []) for (const x of subtree(nodes, id)) set.add(indexOf.get(x) ?? -1);
      // A pipe goes with either of its ends (it is rebuilt where they end up).
      nodes.forEach((n, i) => {
        if (n.link && (set.has(indexOf.get(n.link[0])!) || set.has(indexOf.get(n.link[1])!))) set.add(i);
      });
      hidden = set;
      for (const b of baked) {
        const pos = b.mesh.geometry.getAttribute('position');
        const arr = pos.array as Float32Array;
        if (!b.rest.length) b.rest = arr.slice();
        for (let v = 0; v < b.tag.length; v++) {
          const off = hidden.has(b.tag[v]!);
          arr[v * 3] = off ? 0 : b.rest[v * 3]!;
          arr[v * 3 + 1] = off ? 0 : b.rest[v * 3 + 1]!;
          arr[v * 3 + 2] = off ? 0 : b.rest[v * 3 + 2]!;
        }
        pos.needsUpdate = true;
      }
      for (const p of parts) p.batch.setVisibleAt(p.id, !hidden.has(p.node));
      if (rivets) {
        const rv = rivets;
        owners.rivet.forEach((o, i) => {
          if (hidden.has(o)) rv.setMatrixAt(i, zero);
          else rv.setMatrixAt(i, rivetBase[i]!.clone().setPosition(marks.rivet[i]!));
        });
        rv.instanceMatrix.needsUpdate = true;
      }
      lights?.refresh(hiddenMarks('light'));
      steam?.update(0, hiddenMarks('steam'));
    },
    ghost(id) {
      const n = nodes.find((x) => x.id === id);
      const obj = n ? buildNode(n, false) : null;
      if (!n || !obj) return null;
      // Markers become nothing in a ghost; it shows the shape while dragging.
      const marksIn: Object3D[] = [];
      obj.traverse((o) => {
        if (o.userData.mark) marksIn.push(o);
      });
      for (const o of marksIn) o.removeFromParent();
      obj.name = `ghost:${id}`;
      ghosts.add(obj);
      const spec = familySpec(n.family!)!;
      const fp = spec.footprint(readParams(spec, n.params));
      return {
        object: obj,
        place(at, rot = n.rot, scale = n.scale) {
          standOn(obj, surface, at, rot, fp * scale, scale);
        },
        dispose() {
          obj.traverse((o) => (o as Mesh).geometry?.dispose());
          obj.removeFromParent();
          ghosts.delete(obj);
        },
      };
    },
    setNight(t) {
      baseNight = Math.min(1, Math.max(0, t));
      nightNow = baseNight;
      applyNight(root, t);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      particles?.dispose();
      rig?.dispose();
      air?.dispose();
      orbiters?.dispose();
      ways?.dispose();
      if (scene) scene.s.dispose();
      for (const g of ghosts) g.traverse((o) => (o as Mesh).geometry?.dispose());
      root.traverse((o) => (o as Mesh).geometry?.dispose());
      for (const b of batches) b.dispose();
      for (const m of painted) {
        if (m instanceof MeshStandardMaterial) disposeMaterial(m);
        else m.dispose();
      }
      for (const m of own) m.dispose();
      root.removeFromParent();
    },
    stats: {
      built,
      skipped,
      underAccessories: coveredTree.size,
      overBudget,
      triangles: spent,
      warnings,
      rivets: marks.rivet.length,
      lights: marks.light.length,
      vents: marks.steam.length,
      moving: posed.length,
      bake: bakeStats,
      ms: now() - t0,
    },
  };
}

/** Events that carry whole objects away from their steam vents (the steam hides meanwhile). */
const STEAM_MOVES = new Set(['shatter', 'atomize', 'sprout', 'black-hole', 'card-out']);

/** Turns `o`, a child of `parent`, to the camera, whatever way the planet has turned. */
function faceCamera(o: Object3D, parent: Object3D, camera: Camera): void {
  parent.updateWorldMatrix(true, false);
  parent.getWorldQuaternion(o.quaternion).invert().multiply(camera.quaternion);
}

/** Indices of the nodes in an object tree (each node object carries `userData.node`). */
function treeIds(o: Object3D): number[] {
  const out: number[] = [];
  o.traverse((x) => {
    if (typeof x.userData.node === 'number') out.push(x.userData.node);
  });
  return out;
}

/** The node a part belongs to: the nearest node object above it (-1 for none). */
function ownerOf(o: Object3D): number {
  for (let x: Object3D | null = o; x; x = x.parent)
    if (typeof x.userData.node === 'number') return x.userData.node;
  return -1;
}

function isUnder(o: Object3D, top: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p === top) return true;
  return false;
}
