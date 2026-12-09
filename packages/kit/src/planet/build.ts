/**
 * Builds a planet from a recipe: the painted hull, every object from its family, placed and
 * standing on the surface, then the craft pass (rivets, lights and steam gathered into one
 * instanced mesh each, static parts baked per material).
 *
 * The planet does not own lights, camera or renderer. Apply `moodLight(recipe.mix.mood)` to
 * your own scene; call `update()` before each render and `dispose()` when the planet goes.
 */
import {
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
} from 'three';
import type { PlanetRecipe } from '../core/recipe';
import { validatePlanet } from '../core/validate';
import { hash32, makeRng, subSeed } from '../core/rng';
import { mix, parseHex, toHex } from '../materials/color';
import { makeMaterial, disposeMaterial } from '../materials/material';
import type { PaintClient } from '../materials/client';
import type { PaintRequest } from '../materials/paint';
import { bake, type BakeStats } from '../craft/bake';
import { bulbs, glowMaterial, setNight as applyNight, type Bulbs } from '../craft/light';
import { instances } from '../craft/repeat';
import { placeOnSurface, sinkFor } from '../craft/place';
import { MARKER_COST, familySpec, readParams } from '../mixer/families';
import { HULL_RADIUS, TRIANGLE_BUDGET } from '../mixer/mix';
import { MATERIAL_ROLES, styleSpec, type MaterialRole, type RoleSpec } from '../mixer/styles';
import { familyBuilder, type FamilyContext, type MarkKind } from '../families/index';
import { steamVents, type Steam } from './steam';
import { tempoSpeed } from './mood';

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

export interface BuildOptions {
  materials: MaterialSource;
  /** Hull sphere segments around, 16..128 (default 128; the triangle budget assumes 128 at most). */
  hullSegments?: number;
  /** Texture size of object materials (default 512) and hull width (default 1024). */
  objectTexture?: number;
  hullTexture?: number;
}

export interface BuildStats {
  /** Nodes built and nodes skipped (unknown family, or in a slot: slots arrive in K4). */
  built: number;
  skipped: number;
  /** Nodes left out because they would have taken the planet over `TRIANGLE_BUDGET`. */
  overBudget: number;
  /** Triangles counted while building (an upper bound of what the planet draws per pass). */
  triangles: number;
  /** What the validator changed in the recipe it was given (empty for a mixed recipe). */
  warnings: string[];
  rivets: number;
  lights: number;
  vents: number;
  bake: BakeStats;
  ms: number;
}

export interface BuiltPlanet {
  /** Add this to your scene. Turn `object.rotation.y` to spin the planet. */
  object: Group;
  /** True when the planet has moving parts (gears, hands, steam). */
  animated: boolean;
  /**
   * Call before each render. Halos turn to the camera; with `playing` the moving parts advance
   * by `dt` seconds (scaled by the tempo card). Returns true when something moved.
   */
  update(dt: number, camera: Camera, playing: boolean): boolean;
  /** 0 = day, 1 = night. */
  setNight(t: number): void;
  /** Frees every geometry, material and texture the planet made. */
  dispose(): void;
  stats: BuildStats;
}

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
    {
      key: 'hull',
      object: false,
      repeat: [style.hullRepeat, style.hullRepeat],
      paint: {
        material: recipe.body.material,
        main: palette.main,
        accent: palette.accent,
        wear: recipe.body.wear,
        seed: subSeed(seed, 'hull'),
        width: hullW,
        height: hullW / 2,
      },
    },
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
  const made = await Promise.all(requests.map((r) => opts.materials(r)));
  made.forEach((m) => painted.add(m));
  const [hullMat, ...roleMats] = made as [Material, ...Material[]];
  const mats = Object.fromEntries(MATERIAL_ROLES.map((r, i) => [r, roleMats[i]!])) as Record<
    MaterialRole,
    Material
  >;

  const glass = glowMaterial(style.light, 0.08, 2.6);
  const darkGlass = new MeshStandardMaterial({ color: '#1d2433', roughness: 0.15, metalness: 0.2 });
  const face = new MeshStandardMaterial({ color: '#efe6d0', roughness: 0.6, emissive: '#ffd89a' });
  face.emissiveIntensity = 0;
  face.userData.nightGlow = { day: 0, night: 0.85 };
  const ink = new MeshStandardMaterial({ color: '#211b16', roughness: 0.5, metalness: 0.3 });
  for (const m of [glass, darkGlass, face, ink]) own.add(m);

  // --- hull
  const root = new Group();
  root.name = 'planet';
  const segs = Math.min(128, Math.max(16, Math.round(opts.hullSegments ?? 128)));
  const hull = new Mesh(new SphereGeometry(R, segs, Math.round(segs / 2)), hullMat);
  hull.name = 'hull';
  root.add(hull);
  let spent = countTriangles(hull);
  let overBudget = 0;

  // --- objects
  const site = new Group();
  site.name = 'site';
  root.add(site);
  let built = 0;
  let skipped = 0;
  for (const node of recipe.nodes) {
    const spec = node.family ? familySpec(node.family) : undefined;
    const build = node.family ? familyBuilder(node.family) : undefined;
    if (!spec || !build || (!spec.span && !node.at)) {
      skipped++;
      continue;
    }
    const p = readParams(spec, node.params);
    const ctx: FamilyContext = {
      mats,
      glass,
      darkGlass,
      face,
      ink,
      style,
      rng: makeRng(subSeed(seed, `node:${node.id}`)),
      radius: R,
      node,
    };
    const obj = build(p, ctx);
    obj.name = `${node.family}:${node.id}`;
    if (!spec.span) {
      const [lon, lat] = node.at!;
      placeOnSurface(
        obj,
        lon,
        lat,
        R,
        node.rot,
        sinkFor(spec.footprint(p) * node.scale, R) - 0.002,
        node.scale,
      );
    }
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
    const cost = countTriangles(obj);
    if (spent + cost > TRIANGLE_BUDGET) {
      // Shared materials stay; only this object's own geometry goes.
      obj.traverse((o) => (o as Mesh).geometry?.dispose());
      overBudget++;
      continue;
    }
    spent += cost;
    site.add(obj);
    built++;
  }

  // --- gather markers into planet space
  root.updateMatrixWorld(true);
  const marks: Record<MarkKind, Vector3[]> = { rivet: [], light: [], steam: [] };
  const markers: Object3D[] = [];
  site.traverse((o) => {
    const m = o.userData.mark as { kind: MarkKind; points: Vector3[] } | undefined;
    if (!m) return;
    for (const pt of m.points) marks[m.kind].push(pt.clone().applyMatrix4(o.matrixWorld));
    markers.push(o);
  });
  for (const o of markers) o.removeFromParent();

  // --- moving parts
  const movers: { o: Object3D; axis: 'x' | 'y' | 'z'; speed: number }[] = [];
  site.traverse((o) => {
    const s = o.userData.spin as { axis: 'x' | 'y' | 'z'; speed: number } | undefined;
    if (s) movers.push({ o, ...s });
  });

  // --- bake static parts; free the source geometries the baker copied
  const before = new Set<BufferGeometry>();
  site.traverse((o) => {
    if ((o as Mesh).isMesh) before.add((o as Mesh).geometry);
  });
  const bakeStats = bake(site);
  const after = new Set<BufferGeometry>();
  site.traverse((o) => {
    if ((o as Mesh).isMesh) after.add((o as Mesh).geometry);
  });
  for (const g of before) if (!after.has(g)) g.dispose();

  // --- craft pass: one instanced mesh per marker kind
  const rng = makeRng(subSeed(seed, 'craft'));
  if (marks.rivet.length) {
    const rivets = instances(new IcosahedronGeometry(0.0034, 0), mats.trim, marks.rivet, {
      rng,
      scaleJitter: 0.1,
      colorJitter: 0.15,
    });
    rivets.name = 'rivets';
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
  // Materials made inside the craft helpers (bulb glow, halo, steam) are ours to free too.
  root.traverse((o) => {
    const m = (o as Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) if (!painted.has(x)) own.add(x);
  });

  const speed = tempoSpeed(recipe.mix.tempo);
  const animated = movers.length > 0 || steam !== null;
  let disposed = false;
  return {
    object: root,
    animated,
    update(dt, camera, playing) {
      lights?.update(camera);
      if (!playing || !animated) return false;
      const k = dt * speed;
      for (const m of movers) m.o.rotation[m.axis] += m.speed * k;
      steam?.update(k);
      return true;
    },
    setNight(t) {
      applyNight(root, t);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.traverse((o) => (o as Mesh).geometry?.dispose());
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
      overBudget,
      triangles: spent,
      warnings,
      rivets: marks.rivet.length,
      lights: marks.light.length,
      vents: marks.steam.length,
      bake: bakeStats,
      ms: now() - t0,
    },
  };
}
