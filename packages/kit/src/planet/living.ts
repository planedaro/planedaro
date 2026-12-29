/**
 * The living pass (K7): moves the dwellers along their routes and poses their puppet parts
 * every frame. Everything is a function of the planet clock (and of the show clock for the
 * finale), so scrubbing, a still planet and a recorded video all agree.
 *
 * A creature is a tree of pivots named `limb:<name>` (see families/creatures.ts). Gaits are
 * small hand-tuned cycles: legs swing in diagonal pairs while walking, fold under the body to
 * sit or sleep; wings flap in flight and fold on a perch; heads look around.
 */
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import type { PlanetNode } from '../core/recipe';
import { hash32 } from '../core/rng';
import type { Vec3 } from '../core/sphere';
import { familySpec, readParams } from '../mixer/families';
import {
  flightRoute,
  landCost,
  routeAt,
  routeObstacles,
  stayRoute,
  walkRoute,
  type Perch,
  type Route,
  type RouteState,
} from '../mixer/route';
import { offset, toVec } from '../core/sphere';
import { sinkFor } from '../craft/place';
import { HULL_RADIUS } from '../mixer/mix';
import { ROUND_SURFACE, type Surface } from '../mixer/surface';

/** A built creature and what the living pass needs to move it. */
export interface Creature {
  /** Node index and object. */
  i: number;
  node: PlanetNode;
  o: Object3D;
  kind: string;
  size: number;
  /** In a slot: it never leaves its place. */
  fixed: boolean;
  route: Route;
  /** Rest position (fixed creatures keep it). */
  position: Vector3;
  quaternion: Quaternion;
  scale: number;
  /** The ground it moves over. */
  surface: Surface;
  sink: number;
  limbs: Map<string, { o: Object3D; rest: Quaternion; pos: Vector3 }>;
  /** Planet clock time of the last tap (a happy hop), or -∞. */
  tapped: number;
  phase: number;
}

const v3 = (v: Vec3) => new Vector3(v[0], v[1], v[2]);
const UP = new Vector3(0, 1, 0);

/** Body radius used for routes: half the footprint covers the body, the tail may brush past. */
const bodyOf = (fp: number) => fp * 0.6;

/**
 * Finds the creatures among the posed nodes and works out their routes. `heights` gives the
 * height of every placed object (for perches), `prefer` the node ids walkers visit first.
 */
export function makeCreatures(
  posed: readonly {
    i: number;
    o: Object3D;
    node: PlanetNode;
    position: Vector3;
    quaternion: Quaternion;
    scale: Vector3;
  }[],
  nodes: readonly PlanetNode[],
  heights: ReadonlyMap<string, number>,
  prefer: readonly string[],
  seed: number,
  surface: Surface = ROUND_SURFACE,
): Creature[] {
  const land = landCost(surface, 0.9);
  const out: Creature[] = [];
  const creatureIds = new Set(
    nodes.filter((n) => n.family && familySpec(n.family)?.creature).map((n) => n.id),
  );
  for (const x of posed) {
    const spec = x.node.family ? familySpec(x.node.family) : undefined;
    if (!spec?.creature) continue;
    const p = readParams(spec, x.node.params);
    const fp = spec.footprint(p) * x.node.scale;
    const limbs = new Map<string, { o: Object3D; rest: Quaternion; pos: Vector3 }>();
    x.o.traverse((o) => {
      if (o.name.startsWith('limb:') && !limbs.has(o.name.slice(5)))
        limbs.set(o.name.slice(5), { o, rest: o.quaternion.clone(), pos: o.position.clone() });
    });
    const fixed = !x.node.at;
    const s = `${seed}:${x.node.id}`;
    const nseed = hash32(s);
    let route: Route;
    if (fixed) {
      route = stayRoute(spec.id, [0, 1, 0], [0, 1, 1], nseed);
    } else {
      const home = toVec(x.node.at![0], x.node.at![1]);
      // Where it faces at home: its own rotation.
      const fwd = new Vector3(0, 0, 1).applyQuaternion(x.quaternion);
      const homeLook: Vec3 = [home[0] + fwd.x * 0.01, home[1] + fwd.y * 0.01, home[2] + fwd.z * 0.01];
      if (spec.creature === 'walk') {
        const obstacles = routeObstacles(nodes, bodyOf(fp), creatureIds);
        const spots = nodes
          .filter((n) => n.at && !n.link && n.family && !creatureIds.has(n.id) && familySpec(n.family))
          .map((n) => ({ id: n.id, v: toVec(n.at![0], n.at![1]) }));
        route = walkRoute({ family: spec.id, home, homeLook, obstacles, spots, prefer, seed: nseed, land });
      } else if (spec.creature === 'fly') {
        const perches: Perch[] = [{ v: home, height: 0, look: homeLook }];
        const cands = nodes
          .filter((n) => n.at && !n.link && !creatureIds.has(n.id) && (heights.get(n.id) ?? 0) > 0.02)
          .map((n) => ({ n, v: toVec(n.at![0], n.at![1]) }))
          .filter((c) => angleBetween(c.v, home) < 0.5)
          .sort((a, b) => angleBetween(a.v, home) - angleBetween(b.v, home) || (a.n.id < b.n.id ? -1 : 1))
          .slice(0, 6);
        for (const c of cands)
          perches.push({
            v: c.v,
            height: heights.get(c.n.id)! * 0.98,
            look: offset(c.v, 0.01, (hash32(c.n.id) % 628) / 100),
          });
        route =
          perches.length > 1
            ? flightRoute(spec.id, perches, nseed)
            : stayRoute(spec.id, home, homeLook, nseed);
      } else {
        route = stayRoute(spec.id, home, homeLook, nseed);
      }
    }
    out.push({
      i: x.i,
      node: x.node,
      o: x.o,
      kind: spec.id,
      size: typeof p.size === 'number' ? p.size : 1,
      fixed,
      route,
      position: x.position.clone(),
      quaternion: x.quaternion.clone(),
      scale: x.scale.x,
      surface,
      sink: sinkFor(fp, HULL_RADIUS) - 0.002,
      limbs,
      tapped: -Infinity,
      phase: (nseed % 1000) / 1000,
    });
  }
  return out;
}

function angleBetween(a: Vec3, b: Vec3): number {
  return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
}

const qa = new Quaternion();
const qb = new Quaternion();
const m4 = new Matrix4();
const n = new Vector3();
const f = new Vector3();
const r = new Vector3();
const AX = new Vector3(1, 0, 0);
const AY = new Vector3(0, 1, 0);
const AZ = new Vector3(0, 0, 1);

/** Turns a limb from its rest pose by Euler angles (radians). */
function turn(c: Creature, name: string, x: number, y = 0, z = 0): void {
  const l = c.limbs.get(name);
  if (!l) return;
  l.o.quaternion.copy(l.rest);
  if (y) l.o.quaternion.multiply(qa.setFromAxisAngle(AY, y));
  if (x) l.o.quaternion.multiply(qa.setFromAxisAngle(AX, x));
  if (z) l.o.quaternion.multiply(qa.setFromAxisAngle(AZ, z));
}

function lift(c: Creature, name: string, dy: number, dz = 0): void {
  const l = c.limbs.get(name);
  if (l) l.o.position.set(l.pos.x, l.pos.y + dy, l.pos.z + dz);
}

/** What the finale and taps add on top of the gait: a hop and a look at the action target. */
export interface Reaction {
  /** 0..1 hop amount right now. */
  hop: number;
}

/**
 * Poses every creature for planet clock `t`. `cheer` (0..1) is the finale: everybody hops.
 */
export function poseCreatures(list: readonly Creature[], t: number, cheer: number, tapNow = t): void {
  for (const c of list) {
    const st = routeAt(c.route, t + c.phase * 0.01);
    const tapU = (tapNow - c.tapped) / 0.8;
    const hop = Math.max(
      tapU >= 0 && tapU < 1 ? Math.sin(Math.PI * tapU) : 0,
      cheer > 0 ? Math.abs(Math.sin(cheer * Math.PI * 3)) * Math.min(1, cheer * 6, (1 - cheer) * 6) : 0,
    );
    placeCreature(c, st, hop);
    poseLimbs(c, st, t, hop);
  }
}

function placeCreature(c: Creature, st: RouteState, hop: number): void {
  const k = c.size * c.scale;
  let bodyDrop = 0;
  let pitch = 0;
  const hip = HIP[c.kind] ?? (c.o.userData.creature?.hip as number | undefined) ?? 0;
  if (st.gait === 'sleep') bodyDrop = hip * 0.82 * k;
  else if (st.gait === 'sit') {
    bodyDrop = hip * 0.3 * k;
    pitch = -0.42;
  }
  const hopH = hop * 0.006 * k;
  if (c.fixed) {
    // In a slot: the parent frame holds it; only drop, hop and pitch.
    c.o.position.copy(c.position).addScaledVector(UP, (hopH - bodyDrop) * 1);
    c.o.quaternion.copy(c.quaternion);
    if (pitch) c.o.quaternion.multiply(qb.setFromAxisAngle(AX, pitch));
    return;
  }
  n.set(st.at[0], st.at[1], st.at[2]);
  f.set(st.look[0], st.look[1], st.look[2]).addScaledVector(n, -f.copy(v3(st.look)).dot(n));
  if (f.lengthSq() < 1e-14) f.set(0, 0, 1).applyQuaternion(c.quaternion);
  f.normalize();
  const land = c.surface;
  if (!land.round) {
    // Square to the ground it is on, its look kept along it; fish and birds keep above the sea.
    const lift = c.sink + st.height + hopH - bodyDrop;
    const floats = st.gait === 'fly' || c.kind === 'fish';
    const base = floats ? land.top(st.at) - land.radius(st.at) : 0;
    c.o.position.set(...land.point(st.at, base + lift));
    n.set(...land.up(st.at));
    f.addScaledVector(n, -f.dot(n)).normalize();
  } else c.o.position.copy(n).multiplyScalar(HULL_RADIUS + c.sink + st.height + hopH - bodyDrop);
  r.crossVectors(n, f).normalize();
  m4.makeBasis(r, n, f);
  c.o.quaternion.setFromRotationMatrix(m4);
  if (pitch) c.o.quaternion.multiply(qb.setFromAxisAngle(AX, pitch));
}

/** Hip height per kind at size 1 (planet units): how far the body drops to sit or sleep. */
const HIP: Record<string, number> = {
  cat: 0.0088,
  dog: 0.0112,
  fox: 0.0092,
  robot: 0.004,
  snail: 0,
  owl: 0.002,
};
/** Stride per kind at size 1: distance of one full step cycle. */
const STRIDE: Record<string, number> = { cat: 0.011, dog: 0.014, fox: 0.013, robot: 0.008, snail: 0.004 };

function poseLimbs(c: Creature, st: RouteState, t: number, hop: number): void {
  const k = c.size * c.scale;
  const ph = c.phase * 6.283;
  // Rest pose first, then the gait.
  for (const l of c.limbs.values()) {
    l.o.quaternion.copy(l.rest);
    l.o.position.copy(l.pos);
  }
  const breathe = Math.sin(t * 2.1 + ph);
  if (c.kind === 'bird') return poseFlock(c, st, t);
  if (c.kind === 'fish') return poseSchool(c, t);
  if (c.kind === 'owl') {
    const flap = st.gait === 'fly' ? Math.sin(t * 16 + ph) : 0;
    turn(c, 'wingL', 0, 0, st.gait === 'fly' ? -0.4 - flap * 0.9 : -0.05 * breathe);
    turn(c, 'wingR', 0, 0, st.gait === 'fly' ? 0.4 + flap * 0.9 : 0.05 * breathe);
    // Owls turn their heads a long way round.
    const look = st.gait === 'perch' || st.gait === 'look' ? Math.sin(t * 0.6 + ph) * 1.4 : 0;
    turn(c, 'head', 0, look);
    return;
  }
  if (c.kind === 'snail') {
    const crawl = st.gait === 'walk' ? Math.sin((st.travelled / (STRIDE.snail! * k)) * 6.283) : 0;
    lift(c, 'shell', crawl * 0.0003 * k);
    const sleepy = st.gait === 'sleep' ? 1 : 0;
    turn(c, 'stalkL', sleepy * 1.2, 0, Math.sin(t * 1.3 + ph) * 0.25);
    turn(c, 'stalkR', sleepy * 1.2, 0, -Math.sin(t * 1.1 + ph) * 0.25);
    turn(c, 'head', sleepy * 0.4, Math.sin(t * 0.5 + ph) * 0.3);
    return;
  }
  if (st.gait === 'walk') {
    const s =
      (st.travelled /
        ((STRIDE[c.kind] ?? (c.o.userData.creature?.stride as number | undefined) ?? 0.01) * k)) *
      6.283;
    const sw = Math.sin(s) * 0.55;
    if (c.limbs.has('legL')) {
      // Two legs: a robot, or a pack's duckling and penguin.
      turn(c, 'legL', sw);
      turn(c, 'legR', -sw);
      turn(c, 'armL', -sw * 0.8);
      turn(c, 'armR', sw * 0.8);
      turn(c, 'head', 0, Math.sin(s * 0.5) * 0.1);
    } else {
      turn(c, 'legFL', sw);
      turn(c, 'legBR', sw);
      turn(c, 'legFR', -sw);
      turn(c, 'legBL', -sw);
      turn(c, 'head', Math.cos(s * 2) * 0.05);
      turn(c, 'tail', 0, Math.sin(s) * 0.35);
    }
    return;
  }
  if (c.kind === 'robot') {
    const wave = hop > 0 ? -2.4 : 0;
    turn(c, 'armL', 0, 0, wave ? 0.2 : 0);
    turn(c, 'armR', wave, 0, wave ? -0.4 : 0);
    turn(c, 'head', 0, st.gait === 'look' ? Math.sin(t * 0.8 + ph) * 0.8 : Math.sin(t * 0.3 + ph) * 0.2);
    return;
  }
  // Four-legged rests.
  if (st.gait === 'sleep') {
    // Legs fold under the body (front feet back, back feet forward): a loaf.
    turn(c, 'legFL', 1.45);
    turn(c, 'legFR', 1.45);
    turn(c, 'legBL', -1.45);
    turn(c, 'legBR', -1.45);
    turn(c, 'head', 0.45 + breathe * 0.03, 0.5);
    turn(c, 'tail', 0.9, 0.9);
    return;
  }
  if (st.gait === 'sit') {
    turn(c, 'legFL', 0.42);
    turn(c, 'legFR', 0.42);
    turn(c, 'legBL', -1.35);
    turn(c, 'legBR', -1.35);
    turn(c, 'head', 0.3, Math.sin(t * 0.5 + ph) * 0.3);
    turn(c, 'tail', 0.6, Math.sin(t * 1.5 + ph) * 0.4);
    return;
  }
  // idle / look
  const look = st.gait === 'look' ? Math.sin(t * 0.9 + ph) * 0.75 : Math.sin(t * 0.35 + ph) * 0.25;
  turn(c, 'head', -0.08 * breathe, look);
  turn(c, 'tail', 0, Math.sin(t * 2.2 + ph) * 0.5);
  turn(c, 'earL', Math.max(0, Math.sin(t * 1.7 + ph)) * 0.2);
  turn(c, 'earR', Math.max(0, Math.sin(t * 1.9 + ph)) * 0.2);
}

function poseFlock(c: Creature, st: RouteState, t: number): void {
  const flying = st.gait === 'fly';
  const count = (c.o.userData.creature?.members as number) ?? 0;
  for (let i = 0; i < count; i++) {
    const ph = c.phase * 6.283 + i * 1.7;
    const flap = flying ? Math.sin(t * 22 + ph) : 0;
    turn(c, `wingL${i}`, 0, 0, flying ? -0.2 - flap * 1.0 : 0);
    turn(c, `wingR${i}`, 0, 0, flying ? 0.2 + flap * 1.0 : 0);
    // On a perch they hop now and then and peck.
    const peck = !flying ? Math.max(0, Math.sin(t * 1.3 + ph)) : 0;
    turn(c, `head${i}`, peck * 0.7, !flying ? Math.sin(t * 0.7 + ph) * 0.6 : 0);
    const hop = !flying ? Math.max(0, Math.sin(t * 2.6 + ph * 2)) ** 8 * 0.003 : Math.sin(t * 2 + ph) * 0.002;
    lift(c, `bird${i}`, hop);
  }
}

function poseSchool(c: Creature, t: number): void {
  const count = (c.o.userData.creature?.members as number) ?? 0;
  // The school circles slowly; each fish leaps out now and then, the rest stay under water.
  c.o.quaternion.copy(c.quaternion).multiply(qb.setFromAxisAngle(AY, t * 0.25));
  for (let i = 0; i < count; i++) {
    const period = 4.5 + ((i * 0.83) % 2.5);
    const u = ((t + i * 1.37 + c.phase * 5) % period) / 1.1;
    const name = `fish${i}`;
    const l = c.limbs.get(name);
    if (!l) continue;
    if (u < 1) {
      l.o.position.set(l.pos.x, l.pos.y + Math.sin(Math.PI * u) * 0.026 - 0.004, l.pos.z);
      l.o.quaternion.copy(l.rest).multiply(qa.setFromAxisAngle(AX, -Math.cos(Math.PI * u) * 1.0));
    } else {
      // Under the surface (the opaque sea hides it).
      l.o.position.set(l.pos.x, l.pos.y - 0.012, l.pos.z);
    }
    turn(c, `tail${i}`, 0, Math.sin(t * 12 + i) * 0.5);
  }
}

/** A happy hop for a tapped creature (`t` on the tap clock). */
export function tapCreature(c: Creature, t: number): void {
  c.tapped = t;
}
