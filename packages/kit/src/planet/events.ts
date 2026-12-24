/**
 * Events (K15): shows the whole planet plays when it is poked, before the show's cues.
 *
 *  - `shatter`  every object flies out on its own path, tumbles and settles back in place,
 *  - `atomize`  the planet turns to a cloud of sparkling dust that swirls and gathers again,
 *  - `sprout`   the planet grows from a seed and its objects sprout one after another,
 *  - `quake`    the ground shakes, objects hop, dust puffs up, everything settles.
 *
 * Like the show, an event is a pure function of time: `pieceMove` and `bodyMove` give where
 * everything is at a moment, so a time slider, a still planet and a recording agree, and at the
 * start and at the end everything is exactly at rest. `makeEventRig` applies those moves to a
 * built planet (merged static meshes, moving parts, markers) and restores the rest pose after.
 *
 * Visitors who ask for reduced motion get a calm event instead: a short, gentle breath.
 */
import {
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
  type Mesh,
  type Object3D,
} from 'three';
import { hash32 } from '../core/rng';

/** How long each event lasts, in seconds. */
export const EVENT_SECONDS: Readonly<Record<string, number>> = {
  shatter: 3.2,
  atomize: 4.4,
  sprout: 3.6,
  quake: 2.8,
};

/** How long the calm event (reduced motion) lasts, whatever the event. */
export const CALM_EVENT_SECONDS = 1.2;

/** Sparkling grains of the `atomize` cloud (each is an 8-triangle octahedron). */
export const DUST_GRAINS = 480;

/** Seconds an event lasts (0 for none or an unknown one). */
export function eventSeconds(kind: string | undefined, calm = false): number {
  if (!kind || !(kind in EVENT_SECONDS)) return 0;
  return calm ? CALM_EVENT_SECONDS : EVENT_SECONDS[kind]!;
}

/** One object tree standing on the surface, moved by an event as a whole. */
export interface EventPiece {
  /** Where it stands (planet space, on the hull) and the outward direction there (unit). */
  pivot: Vector3;
  up: Vector3;
  /** Seeds its own path, so every object moves differently. */
  seed: number;
}

/** Where a piece is at a moment of an event, relative to its rest place. */
export interface PieceMove {
  /** Planet-space shift. */
  offset: Vector3;
  /** Turn around `axis` (unit), radians, about the pivot. */
  axis: Vector3;
  angle: number;
  /** Size factor about the pivot. */
  scale: number;
}

/** What the planet as a whole does at a moment of an event. */
export interface BodyMove {
  /** Size factor of the whole planet (hull, objects, paths, rings and moons). */
  scale: number;
  /** Planet-space shift of the whole planet (a quake). */
  shake: Vector3;
  /** Extra size factor of rings and moons (they open out while the objects fly). */
  orbit: number;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0 before `a`, 1 after `b`, smooth in between. */
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Ease out with a small overshoot: 0 → 1 (passes about 1.1 on the way). */
const backOut = (t: number) => {
  const c = 1.7;
  const x = clamp01(t) - 1;
  return 1 + (c + 1) * x * x * x + c * x * x;
};
/** A seeded number in [0, 1) for a piece, channel `k`. */
const rnd = (seed: number, k: number) => (hash32(`${seed}:${k}`) % 100000) / 100000;

/** Two unit tangents at `up` (any pair; seeded pieces pick their own mix of them). */
function tangents(up: Vector3, t1: Vector3, t2: Vector3) {
  t1.set(0, 1, 0);
  if (Math.abs(up.y) > 0.9) t1.set(1, 0, 0);
  t1.cross(up).normalize();
  t2.copy(up).cross(t1).normalize();
}

const ta = new Vector3();
const tb = new Vector3();

/** The rest pose: no shift, no turn, full size. */
function rest(out: PieceMove): PieceMove {
  out.offset.set(0, 0, 0);
  out.axis.set(0, 1, 0);
  out.angle = 0;
  out.scale = 1;
  return out;
}

/** A fresh `PieceMove` at rest. */
export const pieceRest = (): PieceMove =>
  rest({ offset: new Vector3(), axis: new Vector3(), angle: 0, scale: 1 });
/** A fresh `BodyMove` at rest. */
export const bodyRest = (): BodyMove => ({ scale: 1, shake: new Vector3(), orbit: 1 });

/**
 * Where a piece is at moment `t` (seconds) of event `kind`. Outside the event (t < 0 or past its
 * length) and at both ends it is exactly at rest. `R` is the hull radius; `calm` the reduced-motion
 * version (pieces stay still).
 */
export function pieceMove(
  kind: string,
  t: number,
  piece: EventPiece,
  R: number,
  calm: boolean,
  out: PieceMove,
): PieceMove {
  rest(out);
  const len = eventSeconds(kind, calm);
  if (!len || calm || t <= 0 || t >= len) return out;
  const u = t / len;
  const s = piece.seed;
  if (kind === 'shatter') {
    // Out fast, hang and tumble, come back and settle with a tiny bounce.
    const out1 = smooth(0.04, 0.3, u);
    const back = smooth(0.58, 0.9, u);
    const away = out1 * (1 - back);
    tangents(piece.up, ta, tb);
    const a = rnd(s, 1) * Math.PI * 2;
    const dir = ta
      .multiplyScalar(Math.cos(a) * 0.45)
      .addScaledVector(tb, Math.sin(a) * 0.45)
      .add(piece.up)
      .normalize();
    const dist = R * (0.28 + 0.32 * rnd(s, 2));
    out.offset.copy(dir).multiplyScalar(dist * away);
    // A small settle bounce after landing.
    const land = u > 0.9 ? Math.sin(((u - 0.9) / 0.1) * Math.PI) * 0.04 * R * (1 - u) * 10 : 0;
    out.offset.addScaledVector(piece.up, land * 0.25);
    out.axis.set(rnd(s, 3) - 0.5, rnd(s, 4) - 0.5, rnd(s, 5) - 0.5);
    if (out.axis.lengthSq() < 1e-6) out.axis.set(1, 0, 0);
    out.axis.normalize();
    // Whole turns, so it lands facing the way it stood.
    const turns = rnd(s, 6) < 0.5 ? 1 : 2;
    out.angle = (rnd(s, 7) < 0.5 ? -1 : 1) * turns * Math.PI * 2 * smooth(0.06, 0.86, u);
    return out;
  }
  if (kind === 'atomize') {
    // Objects go with the body (it shrinks to nothing); they also sink a little first.
    const gone = smooth(0.04, 0.26, u) * (1 - smooth(0.74, 0.96, u));
    out.scale = 1 - 0.3 * gone;
    return out;
  }
  if (kind === 'sprout') {
    // Sprouts spread from one point of the planet over the surface, like a wave.
    const from = ta.set(0.35, 0.8, 0.5).normalize();
    const reach = Math.acos(Math.max(-1, Math.min(1, from.dot(piece.up)))) / Math.PI;
    const start = 0.28 + 0.5 * reach + 0.04 * rnd(s, 1);
    const g = (u - start) / 0.16;
    out.scale = g <= 0 ? 1e-4 : g >= 1 ? 1 : Math.max(1e-4, backOut(g));
    // A sprout turns up out of the ground, a little twist.
    out.axis.copy(piece.up);
    out.angle = (1 - clamp01(g)) * (rnd(s, 2) < 0.5 ? -1 : 1) * 1.2;
    return out;
  }
  if (kind === 'quake') {
    const env = smooth(0.02, 0.12, u) * (1 - smooth(0.62, 0.9, u));
    const ph = rnd(s, 1);
    const hop = Math.abs(Math.sin((u * 7 + ph) * Math.PI)) * env;
    out.offset.copy(piece.up).multiplyScalar(R * 0.06 * (0.6 + 0.4 * rnd(s, 2)) * hop);
    tangents(piece.up, ta, tb);
    const a = rnd(s, 3) * Math.PI * 2;
    out.axis.copy(ta).multiplyScalar(Math.cos(a)).addScaledVector(tb, Math.sin(a)).normalize();
    out.angle = Math.sin((u * 11 + ph) * Math.PI * 2) * 0.22 * env;
    return out;
  }
  return out;
}

/** What the whole planet does at moment `t` of event `kind` (rest outside the event and at its ends). */
export function bodyMove(kind: string, t: number, R: number, calm: boolean, out: BodyMove): BodyMove {
  out.scale = 1;
  out.orbit = 1;
  out.shake.set(0, 0, 0);
  const len = eventSeconds(kind, calm);
  if (!len || t <= 0 || t >= len) return out;
  const u = t / len;
  if (calm) {
    out.scale = 1 - 0.04 * Math.sin(u * Math.PI);
    return out;
  }
  if (kind === 'shatter') {
    const away = smooth(0.04, 0.3, u) * (1 - smooth(0.58, 0.9, u));
    out.orbit = 1 + 0.35 * away;
    out.scale = 1 - 0.06 * away;
    // A jolt as it breaks and as the pieces land.
    const jolt = Math.max(0, 1 - Math.abs(u - 0.05) / 0.05) + Math.max(0, 1 - Math.abs(u - 0.9) / 0.05);
    out.shake
      .set(Math.sin(u * 190), Math.sin(u * 230 + 1), Math.sin(u * 170 + 2))
      .multiplyScalar(R * 0.012 * jolt);
    return out;
  }
  if (kind === 'atomize') {
    const gone = smooth(0.04, 0.3, u) * (1 - smooth(0.72, 0.97, u));
    out.scale = Math.max(0.001, 1 - gone);
    out.orbit = 1;
    return out;
  }
  if (kind === 'sprout') {
    // From a seed: it rests tiny for a moment, then grows with a soft overshoot.
    const g = (u - 0.06) / 0.3;
    out.scale = g <= 0 ? 0.06 : g >= 1 ? 1 : 0.06 + 0.94 * backOut(g);
    return out;
  }
  if (kind === 'quake') {
    const env = smooth(0.02, 0.12, u) * (1 - smooth(0.62, 0.9, u));
    out.shake
      .set(Math.sin(u * 97), Math.sin(u * 131 + 1.3) * 0.5, Math.sin(u * 113 + 2.1))
      .multiplyScalar(R * 0.03 * env);
    return out;
  }
  return out;
}

/** A merged static mesh: its `tag` attribute names the node of every vertex. */
export interface EventBaked {
  mesh: Mesh;
  tag: Float32Array;
  /** Rest positions (filled on first use; shared with hiding). */
  rest: Float32Array;
  /** Rest normals (filled on first use). */
  restNormals?: Float32Array;
}

/** What `makeEventRig` moves. */
export interface EventRigInput {
  kind: string;
  calm: boolean;
  /** Hull radius. */
  radius: number;
  seed: number;
  /** Children of the planet root moved as a whole (hull, objects, paths, markers…). */
  body: readonly Object3D[];
  /** Rings and moons (also moved as a whole), or null. */
  orbit: Object3D | null;
  /** Merged static meshes. */
  baked: EventBaked[];
  /** Piece of every node index (-1: none, e.g. a connector). */
  pieceOf: (node: number) => number;
  pieces: readonly EventPiece[];
  /** True when a node is hidden (its vertices stay folded). */
  hidden: (node: number) => boolean;
  /** Static marker points (rivets, lamps) and their owner nodes; moved in place with their pieces. */
  marks: readonly { points: Vector3[]; owners: readonly number[] }[];
  /** Dust colours (palette). */
  colors: readonly string[];
}

/** An event applied to a built planet. */
export interface EventRig {
  readonly kind: string;
  /** Seconds the event lasts. */
  readonly length: number;
  /** The `atomize` dust cloud (add it to the planet), or null. */
  readonly object: Object3D | null;
  /** Triangles the rig adds (the dust cloud). */
  readonly triangles: number;
  /**
   * Poses the body, the merged meshes and the markers for event moment `t` (seconds). Outside
   * the event everything goes back to rest once. Returns true when markers moved.
   */
  apply(t: number): boolean;
  /** Adds the event's move at moment `t` to a moving piece's object, posed this frame. */
  movePosed(piece: number, t: number, o: Object3D): void;
  dispose(): void;
}

/** Applies event `kind` to the parts of a built planet. */
export function makeEventRig(input: EventRigInput): EventRig {
  const { kind, calm, radius: R, pieces } = input;
  const length = eventSeconds(kind, calm);
  const restOf = input.body.map((o) => ({ o, p: o.position.clone(), s: o.scale.clone() }));
  const orbitRest = input.orbit ? { p: input.orbit.position.clone(), s: input.orbit.scale.clone() } : null;
  const marksRest = input.marks.map((m) => m.points.map((p) => p.clone()));
  const moves = pieces.map(() => pieceRest());
  const mats = pieces.map(() => new Matrix4());
  const body = bodyRest();
  const nm = new Matrix4();
  const q = new Quaternion();
  const v = new Vector3();
  let dirty = false;

  // --- the dust cloud (atomize only, not for the calm event)
  let dust: InstancedMesh | null = null;
  const grains: {
    home: Vector3;
    spread: number;
    turns: number;
    born: number;
    size: number;
    tilt: Vector3;
  }[] = [];
  if (kind === 'atomize' && !calm) {
    const mat = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    mat.name = 'event-dust';
    dust = new InstancedMesh(new OctahedronGeometry(1, 0), mat, DUST_GRAINS);
    dust.name = 'event-dust';
    dust.frustumCulled = false;
    dust.castShadow = false;
    dust.userData.noExport = true;
    const color = new Color();
    const pal = [...input.colors, '#ffffff', '#fff3c4'];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < DUST_GRAINS; i++) {
      const y = 1 - (2 * (i + 0.5)) / DUST_GRAINS;
      const r = Math.sqrt(1 - y * y);
      const a = golden * i;
      const home = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(R * 1.01);
      const s = hash32(`${input.seed}:dust:${i}`);
      grains.push({
        home,
        spread: 0.15 + 0.35 * rnd(s, 1),
        turns: rnd(s, 2) < 0.6 ? 1 : 2,
        // The top lets go first, the bottom last (a sweep down the planet).
        born: 0.03 + 0.2 * ((1 - y) / 2) + 0.03 * rnd(s, 3),
        size: R * (0.007 + 0.008 * rnd(s, 4)),
        tilt: new Vector3(rnd(s, 5) - 0.5, 1, rnd(s, 6) - 0.5).normalize(),
      });
      color.set(pal[Math.floor(rnd(s, 7) * pal.length)]!);
      dust.setColorAt(i, color);
    }
    if (dust.instanceColor) dust.instanceColor.needsUpdate = true;
    dust.count = DUST_GRAINS;
    dust.visible = false;
  }
  const zero = new Matrix4().makeScale(0, 0, 0);
  const gm = new Matrix4();
  const placeDust = (u: number) => {
    if (!dust) return;
    if (u <= 0 || u >= 1) {
      dust.visible = false;
      return;
    }
    dust.visible = true;
    for (let i = 0; i < grains.length; i++) {
      const g = grains[i]!;
      const life = smooth(g.born, g.born + 0.08, u) * (1 - smooth(0.88, 0.99, u));
      if (life <= 0) {
        dust.setMatrixAt(i, zero);
        continue;
      }
      // Out to a cloud, swirl round a tilted axis, back home: whole turns, so it lands where it rose.
      const out = smooth(g.born, 0.42, u) * (1 - smooth(0.66, 0.95, u));
      const turn = g.turns * Math.PI * 2 * smooth(g.born, 0.95, u);
      v.copy(g.home).multiplyScalar(1 + g.spread * out);
      q.setFromAxisAngle(g.tilt, turn);
      v.applyQuaternion(q);
      const twinkle = 0.75 + 0.25 * Math.sin(u * 60 + i);
      const sz = g.size * life * twinkle;
      gm.makeRotationY(i + u * 8)
        .scale(ta.set(sz, sz, sz))
        .setPosition(v);
      dust.setMatrixAt(i, gm);
    }
    dust.instanceMatrix.needsUpdate = true;
  };

  /** Matrix of a piece's move: about its pivot, turn and size, then shift. */
  const pieceMatrix = (i: number, m: PieceMove, out: Matrix4) => {
    const p = pieces[i]!.pivot;
    q.setFromAxisAngle(m.axis, m.angle);
    out.compose(v.copy(p).add(m.offset), q, ta.set(m.scale, m.scale, m.scale));
    return out.multiply(nm.makeTranslation(-p.x, -p.y, -p.z));
  };

  const restore = () => {
    for (const r of restOf) {
      r.o.position.copy(r.p);
      r.o.scale.copy(r.s);
    }
    if (input.orbit && orbitRest) {
      input.orbit.position.copy(orbitRest.p);
      input.orbit.scale.copy(orbitRest.s);
    }
    for (const b of input.baked) {
      if (!b.rest.length) continue;
      const pos = b.mesh.geometry.getAttribute('position');
      const arr = pos.array as Float32Array;
      for (let k = 0; k < b.tag.length; k++) {
        const off = input.hidden(b.tag[k]!);
        arr[k * 3] = off ? 0 : b.rest[k * 3]!;
        arr[k * 3 + 1] = off ? 0 : b.rest[k * 3 + 1]!;
        arr[k * 3 + 2] = off ? 0 : b.rest[k * 3 + 2]!;
      }
      pos.needsUpdate = true;
      const nrm = b.mesh.geometry.getAttribute('normal');
      if (nrm && b.restNormals) {
        (nrm.array as Float32Array).set(b.restNormals);
        nrm.needsUpdate = true;
      }
      b.mesh.geometry.computeBoundingSphere();
    }
    input.marks.forEach((m, j) => m.points.forEach((p, k) => p.copy(marksRest[j]![k]!)));
    placeDust(-1);
  };

  return {
    kind,
    length,
    object: dust,
    triangles: dust ? DUST_GRAINS * 8 : 0,
    apply(t) {
      if (!length || t < 0 || t >= length) {
        if (!dirty) return false;
        dirty = false;
        restore();
        return true;
      }
      dirty = true;
      bodyMove(kind, t, R, calm, body);
      for (const r of restOf) {
        r.o.position.copy(r.p).multiplyScalar(body.scale).add(body.shake);
        r.o.scale.copy(r.s).multiplyScalar(body.scale);
      }
      if (input.orbit && orbitRest) {
        input.orbit.position.copy(orbitRest.p).multiplyScalar(body.scale).add(body.shake);
        input.orbit.scale.copy(orbitRest.s).multiplyScalar(body.scale * body.orbit);
      }
      placeDust(t / length);
      // Pieces: only when they move (the calm event and atomize keep the merged meshes still
      // relative to the body, except atomize's small sink).
      let any = false;
      for (let i = 0; i < pieces.length; i++) {
        pieceMove(kind, t, pieces[i]!, R, calm, moves[i]!);
        pieceMatrix(i, moves[i]!, mats[i]!);
        const m = moves[i]!;
        if (m.angle !== 0 || m.scale !== 1 || m.offset.lengthSq() > 0) any = true;
      }
      if (!any && !input.baked.some((b) => b.rest.length)) return false;
      for (const b of input.baked) {
        const pos = b.mesh.geometry.getAttribute('position');
        const arr = pos.array as Float32Array;
        if (!b.rest.length) b.rest = arr.slice();
        const nrm = b.mesh.geometry.getAttribute('normal');
        const narr = nrm ? (nrm.array as Float32Array) : null;
        if (narr && !b.restNormals) b.restNormals = narr.slice();
        const rp = b.rest;
        const rn = b.restNormals;
        for (let k = 0; k < b.tag.length; k++) {
          const tag = b.tag[k]!;
          const pi = input.pieceOf(tag);
          const k3 = k * 3;
          if (input.hidden(tag)) {
            arr[k3] = arr[k3 + 1] = arr[k3 + 2] = 0;
            continue;
          }
          if (pi < 0) {
            arr[k3] = rp[k3]!;
            arr[k3 + 1] = rp[k3 + 1]!;
            arr[k3 + 2] = rp[k3 + 2]!;
            continue;
          }
          const e = mats[pi]!.elements;
          const x = rp[k3]!;
          const y = rp[k3 + 1]!;
          const z = rp[k3 + 2]!;
          arr[k3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
          arr[k3 + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
          arr[k3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
          if (narr && rn && moves[pi]!.angle !== 0) {
            // Turn the normal with the piece (size is uniform, so no inverse is needed).
            const nx = rn[k3]!;
            const ny = rn[k3 + 1]!;
            const nz = rn[k3 + 2]!;
            const s = moves[pi]!.scale || 1;
            narr[k3] = (e[0]! * nx + e[4]! * ny + e[8]! * nz) / s;
            narr[k3 + 1] = (e[1]! * nx + e[5]! * ny + e[9]! * nz) / s;
            narr[k3 + 2] = (e[2]! * nx + e[6]! * ny + e[10]! * nz) / s;
          } else if (narr && rn) {
            narr[k3] = rn[k3]!;
            narr[k3 + 1] = rn[k3 + 1]!;
            narr[k3 + 2] = rn[k3 + 2]!;
          }
        }
        pos.needsUpdate = true;
        if (nrm) nrm.needsUpdate = true;
        // Flying pieces leave the mesh's old bounds: keep it from being culled.
        b.mesh.frustumCulled = false;
      }
      input.marks.forEach((m, j) =>
        m.points.forEach((p, k) => {
          const pi = input.pieceOf(m.owners[k]!);
          p.copy(marksRest[j]![k]!);
          if (pi >= 0) p.applyMatrix4(mats[pi]!);
        }),
      );
      return true;
    },
    movePosed(piece, t, o) {
      if (piece < 0 || piece >= pieces.length || !length || t < 0 || t >= length) return;
      const m = pieceMove(kind, t, pieces[piece]!, R, calm, moves[piece]!);
      if (m.angle === 0 && m.scale === 1 && m.offset.lengthSq() === 0) return;
      o.updateMatrix();
      o.matrix.premultiply(pieceMatrix(piece, m, gm));
      o.matrix.decompose(o.position, o.quaternion, o.scale);
    },
    dispose() {
      if (dust) {
        dust.geometry.dispose();
        (dust.material as MeshBasicMaterial).dispose();
        dust.removeFromParent();
      }
    },
  };
}
