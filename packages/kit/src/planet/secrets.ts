/**
 * Secrets (K7). Every planet with a secret card hides one small surprise behind one of its
 * objects, the keeper (a rock, a tree, a bush, the telescope…). A faint glint over the keeper
 * every ~20 seconds is the only hint. Tapping the keeper opens the secret: a short scene plays
 * once, `onSecret` tells the site, and the keeper goes quiet. The kit stores nothing: a site
 * that wants the secret to stay found passes `secretFound: true` next time.
 *
 * Scenes are built only when the secret opens (nothing to draw or pay for before), and are
 * functions of real time since the tap, so they play on a still planet too.
 */
import {
  AdditiveBlending,
  ConeGeometry,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { PlanetNode } from '../core/recipe';
import { hash32 } from '../core/rng';
import type { Emitter } from './particles';

/** Families each secret likes to hide behind, best first. */
const KEEPERS: Record<string, readonly string[]> = {
  comet: ['telescope', 'antenna', 'tower', 'rock'],
  'shooting-star': ['telescope', 'rock', 'tree', 'bush'],
  'tiny-ufo': ['rock', 'antenna', 'tree', 'bush'],
  fireflies: ['bush', 'flower', 'tree', 'rock'],
  'secret-door': ['tree', 'rock', 'house', 'tower'],
  'bottle-message': ['rock', 'boat', 'bush', 'tree'],
  'whale-cloud': ['tree', 'rock', 'bush', 'tower'],
};

/** How long each scene plays, seconds. */
export const SECRET_SECONDS: Record<string, number> = {
  comet: 4,
  'shooting-star': 3.5,
  'tiny-ufo': 6,
  fireflies: 8,
  'secret-door': 5.5,
  'bottle-message': 5,
  'whale-cloud': 8,
};

/** The keeper of a planet's secret: an object on the ground, chosen from the recipe alone. */
export function secretKeeper(nodes: readonly PlanetNode[], secret: string, seed: number): string | null {
  const likes = KEEPERS[secret];
  if (!likes) return null;
  const ground = nodes.filter((n) => n.at && !n.link && n.family);
  for (const fam of likes) {
    const c = ground.filter((n) => n.family === fam);
    if (c.length) return c[hash32(`${seed}:keeper`) % c.length]!.id;
  }
  return ground[0]?.id ?? null;
}

export interface SecretScene {
  object: Group;
  /** Poses the scene `t` seconds after it opened; returns false once it is over. */
  update(t: number): boolean;
  /** Particles the scene throws (added to the planet's pool when it opens, on the real clock). */
  emitters(start: number): Emitter[];
  dispose(): void;
}

const lit = (color: string): MeshBasicMaterial => {
  const m = new MeshBasicMaterial({ color, toneMapped: false });
  m.name = 'secret';
  return m;
};

/**
 * Builds the scene of `secret` at `at` (planet space, on the ground at the keeper) with outward
 * direction `up`, `height` the keeper's height.
 */
const ease = (x: number) => x * x * (3 - 2 * x);
const still = (_t: number): void => undefined;
const noEmitters = (_start: number): Emitter[] => [];

export function makeSecretScene(
  secret: string,
  at: Vector3,
  up: Vector3,
  height: number,
  seed: number,
): SecretScene {
  const g = new Group();
  g.name = `secret:${secret}`;
  const mats: Material[] = [];
  const geos: BufferGeometry[] = [];
  const keep = <T extends Material>(m: T) => (mats.push(m), m);
  const geo = <T extends BufferGeometry>(x: T) => (geos.push(x), x);
  const side = new Vector3(0, 1, 0).cross(up).normalize();
  if (side.lengthSq() < 0.5) side.set(1, 0, 0);
  const fwd = new Vector3().crossVectors(side, up).normalize();
  const top = at.clone().addScaledVector(up, height);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up);
  const len = SECRET_SECONDS[secret] ?? 4;
  let pose: (t: number) => void = still;
  let emit: (start: number) => Emitter[] = noEmitters;

  if (secret === 'comet' || secret === 'shooting-star') {
    const many = secret === 'shooting-star' ? 3 : 1;
    const heads: { head: Mesh; tail: Mesh[]; a: Vector3; b: Vector3; delay: number }[] = [];
    for (let i = 0; i < many; i++) {
      const head = new Mesh(
        geo(new IcosahedronGeometry(secret === 'comet' ? 0.012 : 0.006, 1)),
        keep(lit('#fff6d8')),
      );
      g.add(head);
      const tail: Mesh[] = [];
      for (let k = 0; k < 10; k++) {
        const m = new Mesh(head.geometry, keep(lit(k < 4 ? '#ffe9a8' : '#9fd8ff')));
        g.add(m);
        tail.push(m);
      }
      const h = 0.35 + i * 0.07;
      const a = top
        .clone()
        .addScaledVector(up, h)
        .addScaledVector(side, -0.6)
        .addScaledVector(fwd, 0.15 * i);
      const b = top
        .clone()
        .addScaledVector(up, h * 0.55)
        .addScaledVector(side, 0.6)
        .addScaledVector(fwd, -0.1 * i);
      heads.push({ head, tail, a, b, delay: i * 0.6 });
    }
    pose = (t) => {
      for (const x of heads) {
        const u = Math.min(1, Math.max(0, (t - x.delay) / (len - 1.4)));
        const on = u > 0 && u < 1;
        x.head.visible = on;
        x.head.position.lerpVectors(x.a, x.b, u);
        x.tail.forEach((m, k) => {
          const uu = Math.max(0, u - (k + 1) * 0.018);
          m.visible = on;
          m.position.lerpVectors(x.a, x.b, uu);
          m.scale.setScalar(1 - k / 11);
        });
      }
    };
  } else if (secret === 'tiny-ufo') {
    const metal = keep(new MeshStandardMaterial({ color: '#b9c2cc', metalness: 0.8, roughness: 0.3 }));
    const ufo = new Group();
    const disc = new Mesh(
      geo(
        new LatheGeometry(
          [new Vector2(0, -0.003), new Vector2(0.016, 0), new Vector2(0.006, 0.004), new Vector2(0, 0.0045)],
          18,
        ),
      ),
      metal,
    );
    const dome = new Mesh(geo(new IcosahedronGeometry(0.006, 1)), keep(lit('#9ff0c8')));
    dome.position.y = 0.004;
    const beam = new Mesh(
      geo(new ConeGeometry(0.014, 0.05, 16, 1, true)),
      keep(
        new MeshBasicMaterial({
          color: '#c8ffe6',
          transparent: true,
          opacity: 0.25,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    beam.position.y = -0.027;
    ufo.add(disc, dome, beam);
    ufo.quaternion.copy(q);
    g.add(ufo);
    pose = (t) => {
      const u = t / len;
      const rise = ease(Math.min(1, t / 1.2));
      const away = Math.max(0, (t - (len - 1.5)) / 1.5);
      ufo.visible = u < 1;
      beam.visible = t > 1.2 && away === 0;
      ufo.position
        .copy(top)
        .addScaledVector(up, 0.02 + rise * 0.05 + away * away * 0.5 + Math.sin(t * 3) * 0.003)
        .addScaledVector(side, Math.sin(t * 1.3) * 0.01 + away * 0.3);
      ufo.rotation.set(0, 0, 0);
      ufo.quaternion.copy(q).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t * 4));
    };
  } else if (secret === 'secret-door') {
    const wood = keep(new MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.8 }));
    const glow = keep(lit('#ffe0a0'));
    const frame = new Mesh(geo(new IcosahedronGeometry(1, 0)), glow);
    frame.geometry.scale(0.006, 0.009, 0.0008);
    const pivot = new Group();
    const door = new Mesh(geo(new IcosahedronGeometry(1, 1)), wood);
    door.geometry.scale(0.006, 0.009, 0.0012);
    door.position.x = 0.006;
    pivot.add(door);
    pivot.position.x = -0.006;
    const holder = new Group();
    holder.add(frame, pivot);
    holder.quaternion.copy(q);
    // In front of the keeper, standing on the ground.
    holder.position.copy(at).addScaledVector(fwd, 0.012).addScaledVector(up, 0.009);
    g.add(holder);
    pose = (t) => {
      const grow = ease(Math.min(1, t / 0.6)) * (t > len - 0.6 ? Math.max(0, (len - t) / 0.6) : 1);
      holder.scale.setScalar(Math.max(0.0001, grow));
      pivot.rotation.y = -ease(Math.min(1, Math.max(0, (t - 0.9) / 1.2))) * 1.9;
    };
    emit = (start) => [
      {
        kind: 'sparkle',
        at: holder.position.clone(),
        up: up.clone(),
        clock: 'real',
        start: start + 1.4,
        duration: 2.6,
        count: 30,
        seed: seed + 1,
      },
    ];
  } else if (secret === 'bottle-message') {
    const glass = keep(
      new MeshStandardMaterial({
        color: '#7fc8a8',
        roughness: 0.1,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    const bottle = new Mesh(
      geo(
        new LatheGeometry(
          [
            new Vector2(0, 0),
            new Vector2(0.004, 0),
            new Vector2(0.0045, 0.008),
            new Vector2(0.0018, 0.011),
            new Vector2(0.0016, 0.014),
            new Vector2(0, 0.014),
          ],
          10,
        ),
      ),
      glass,
    );
    bottle.quaternion.copy(q);
    g.add(bottle);
    const base = at.clone().addScaledVector(fwd, 0.014);
    pose = (t) => {
      const pop = ease(Math.min(1, t / 0.8));
      const end = t > len - 0.6 ? Math.max(0, (len - t) / 0.6) : 1;
      bottle.position
        .copy(base)
        .addScaledVector(up, -0.014 + pop * 0.014 + Math.max(0, Math.sin(t * 6) * 0.002));
      bottle.scale.setScalar(Math.max(0.0001, end));
    };
    emit = (start) => [
      {
        kind: 'letter',
        at: base.clone().addScaledVector(up, 0.014),
        up: up.clone(),
        clock: 'real',
        start: start + 1,
        duration: 2.5,
        count: 6,
        seed: seed + 2,
      },
    ];
  } else if (secret === 'whale-cloud') {
    const white = keep(
      new MeshStandardMaterial({ color: '#f4f7ff', roughness: 1, transparent: true, opacity: 0.95 }),
    );
    const whale = new Group();
    for (const [x, y, z, sx, sy, sz] of [
      [0, 0, 0, 0.05, 0.026, 0.026],
      [0.04, 0.004, 0, 0.022, 0.02, 0.02],
      [-0.05, 0.006, 0, 0.022, 0.01, 0.016],
      [-0.07, 0.014, 0, 0.012, 0.006, 0.02],
      [0.008, -0.02, 0.014, 0.014, 0.004, 0.01],
    ] as const) {
      const m = new Mesh(geo(new IcosahedronGeometry(1, 1)), white);
      // Twice the numbers above: a whale is a big cloud.
      m.geometry.scale(sx * 2, sy * 2, sz * 2);
      m.position.set(x * 2, y * 2, z * 2);
      whale.add(m);
    }
    whale.quaternion.copy(q);
    g.add(whale);
    const a = top.clone().addScaledVector(up, 0.28).addScaledVector(side, -0.4);
    const b = top.clone().addScaledVector(up, 0.3).addScaledVector(side, 0.4);
    pose = (t) => {
      const u = t / len;
      whale.visible = u < 1;
      whale.position.lerpVectors(a, b, u).addScaledVector(up, Math.sin(t * 1.4) * 0.01);
      const s = Math.min(1, t / 0.8, (len - t) / 0.8);
      whale.scale.setScalar(Math.max(0.0001, s));
    };
    emit = (start) => [
      {
        kind: 'puff',
        at: a.clone().lerp(b, 0.5).addScaledVector(up, 0.03),
        up: up.clone(),
        clock: 'real',
        start: start + 2.5,
        duration: 2.5,
        count: 10,
        seed: seed + 3,
      },
    ];
  } else {
    // fireflies: only particles, a little swarm round the keeper.
    emit = (start) => [
      {
        kind: 'sparkle',
        at: at.clone().addScaledVector(up, Math.max(0.01, height * 0.5)),
        up: up.clone(),
        clock: 'real',
        start,
        duration: len,
        count: 36,
        size: 1.4,
        colors: ['#e8ff8a', '#c6ff6a', '#fff3a0'],
        seed: seed + 4,
      },
    ];
  }

  return {
    object: g,
    update(t) {
      pose(t);
      return t < len;
    },
    emitters: (start) => emit(start),
    dispose() {
      for (const x of geos) x.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
