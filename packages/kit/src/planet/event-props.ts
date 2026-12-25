/**
 * Things an event brings along (K15b): the black hole, the sun and moon of an eclipse or of a day
 * gone by in seconds, falling meteors, fireworks and the card a planet pops out of.
 *
 * Like the events themselves they are a pure function of time: `place(u)` poses them for a
 * moment (0..1 of the event) and hides them outside it. They are lights and signs, not things:
 * no shadow, never in an exported model.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { hash32 } from '../core/rng';

/** 0 before `a`, 1 after `b`, smooth in between. */
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 outside `a`..`d`, 1 between `b` and `c`. */
const within = (a: number, b: number, c: number, d: number, x: number) =>
  smooth(a, b, x) * (1 - smooth(c, d, x));
const rnd = (key: string) => (hash32(key) % 100000) / 100000;

/** Where the black hole opens, in hull radii (planet space): straight above the north pole. */
export const HOLE_AT = new Vector3(0, 1.5, 0);

/** One meteor: where it lands (unit direction), where it comes from and when it lands (0..1). */
export interface Meteor {
  to: Vector3;
  from: Vector3;
  lands: number;
}

/** The shower: the same for every planet, so the objects know when to hop. */
export const METEORS: readonly Meteor[] = Array.from({ length: 22 }, (_, i) => {
  const a = i * 2.4 + rnd(`meteor:${i}:a`);
  const y = 0.2 + 0.7 * rnd(`meteor:${i}:y`);
  const r = Math.sqrt(1 - y * y);
  const to = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  // All fall the same way, slanting; a little spread keeps them from looking ruled.
  const from = new Vector3(0.75 + 0.2 * rnd(`meteor:${i}:x`), 1, -0.25 + 0.3 * rnd(`meteor:${i}:z`));
  from.normalize();
  // It must come down on that side of the planet, not up through the ground: move the spot over.
  const side = from.dot(to);
  if (side < 0.25) to.addScaledVector(from, 0.35 - side).normalize();
  return { to, from, lands: 0.24 + (0.56 * (i + rnd(`meteor:${i}:t`) * 0.8)) / 22 };
});

/** One firework: where it bursts (hull radii) and when (0..1). */
export interface Burst {
  at: Vector3;
  when: number;
  size: number;
}

/** The fireworks: the same for every planet, so the town can hop to every bang. */
export const BURSTS: readonly Burst[] = Array.from({ length: 7 }, (_, i) => {
  const a = i * 2.4;
  const out = 0.45 + 0.5 * rnd(`burst:${i}:r`);
  return {
    at: new Vector3(Math.cos(a) * out, 1.35 + 0.25 * rnd(`burst:${i}:y`), Math.sin(a) * out),
    when: 0.2 + i * 0.085,
    size: 0.3 + 0.14 * rnd(`burst:${i}:s`),
  };
});
const SPARKS = 40;

/** What an event brings along. */
export interface EventProps {
  /** Add it to the planet. */
  object: Group;
  triangles: number;
  /** True when it must be turned to the camera (sky bodies, the card). */
  facing: boolean;
  /**
   * Poses everything for moment `u` (0..1); hidden outside it. `night`: the planet's own mood is a
   * night, so its day in seconds starts under the moon.
   */
  place(u: number, night?: boolean): void;
  dispose(): void;
}

/** A flat ring in the XZ plane whose colour runs from `inside` to `outside`. */
function gradientRing(
  inner: number,
  outer: number,
  inside: string,
  outside: string,
  streaks = 0,
  ragged = 0,
  n = 128,
) {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const a = new Color(inside);
  const b = new Color(outside);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    // Streaks make a turning ring readable and a corona ragged.
    const k = 1 - streaks * (0.5 + 0.5 * Math.sin(t * 3 + 2 * Math.sin(t * 2)));
    const ray = 0.5 + 0.2 * Math.sin(t * 5 + 1) + 0.18 * Math.sin(t * 13) + 0.12 * Math.sin(t * 29 + 2);
    const far = inner + (outer - inner) * (1 - ragged * ray);
    pos.push(Math.cos(t) * inner, 0, Math.sin(t) * inner, Math.cos(t) * far, 0, Math.sin(t) * far);
    col.push(a.r * k, a.g * k, a.b * k, b.r * k, b.g * k, b.b * k);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  return g;
}

/** Light added to the picture (black is nothing). */
const glow = (color = '#ffffff', vertexColors = false) =>
  new MeshBasicMaterial({
    color,
    vertexColors,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });

/** The things event `kind` brings along, or null when it needs none. */
export function makeEventProps(
  kind: string,
  R: number,
  seed: number,
  colors: readonly string[],
): EventProps | null {
  const object = new Group();
  object.name = 'event-props';
  object.visible = false;
  const add = (g: BufferGeometry, m: Material, order = 0) => {
    const mesh = new Mesh(g, m);
    mesh.renderOrder = order;
    object.add(mesh);
    return mesh;
  };
  const many = (g: BufferGeometry, m: Material, count: number) => {
    const mesh = new InstancedMesh(g, m, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    object.add(mesh);
    return mesh;
  };
  const m4 = new Matrix4();
  const q = new Quaternion();
  const v = new Vector3();
  const s = new Vector3();
  const zero = new Matrix4().makeScale(0, 0, 0);
  const pal = colors.length ? colors : ['#ffd166'];
  let pose: ((u: number, night: boolean) => void) | null = null;
  let facing = false;

  if (kind === 'black-hole') {
    const hole = add(new SphereGeometry(0.17 * R, 24, 16), new MeshBasicMaterial({ color: '#000000' }));
    const disc = add(gradientRing(0.19 * R, 0.55 * R, '#ffb45c', '#000000', 0.55), glow('#ffffff', true), 4);
    const rim = add(gradientRing(0.175 * R, 0.215 * R, '#fff2d6', '#000000'), glow('#ffffff', true), 5);
    pose = (u) => {
      const k = Math.max(1e-4, within(0.02, 0.16, 0.8, 0.95, u));
      for (const o of [hole, disc, rim]) {
        o.position.copy(HOLE_AT).multiplyScalar(R);
        o.scale.setScalar(k);
      }
      disc.rotation.set(0.25, u * 26, 0.1);
      rim.rotation.set(0.25, 0, 0.1);
    };
  } else if (kind === 'eclipse') {
    facing = true;
    const r = 0.23 * R;
    const sky = new Vector3(0.74 * R, 0.92 * R, -0.35 * R);
    const corona = add(
      gradientRing(r * 0.9, r * 3, '#fff0cc', '#000000', 0.15, 0.6),
      glow('#ffffff', true),
      3,
    );
    corona.rotation.x = Math.PI / 2;
    const sunMat = new MeshBasicMaterial({ color: '#ffd873', toneMapped: false });
    const sun = add(new SphereGeometry(r, 24, 16), sunMat);
    const moonMat = new MeshBasicMaterial({ color: '#8d93ad', toneMapped: false });
    const moon = add(new SphereGeometry(r * 0.94, 24, 16), moonMat);
    const lit = new Color('#8d93ad');
    const dark = new Color('#05060c');
    pose = (u) => {
      const k = Math.max(1e-4, within(0, 0.12, 0.88, 1, u));
      const cover = within(0.3, 0.48, 0.58, 0.76, u);
      sun.position.copy(sky);
      sun.scale.setScalar(k);
      corona.position.copy(sky);
      corona.scale.setScalar(k * (0.35 + 0.65 * cover));
      // The moon crosses the sun and rests in front of it for a moment.
      const x = (smooth(0.1, 0.5, u) - 1 + smooth(0.56, 0.95, u)) * 4 * r;
      moon.position.set(sky.x + x, sky.y - x * 0.35, sky.z + r * 1.4);
      moon.scale.setScalar(k);
      moonMat.color.copy(lit).lerp(dark, cover);
    };
  } else if (kind === 'day-night') {
    facing = true;
    const sun = add(
      new SphereGeometry(0.15 * R, 24, 16),
      new MeshBasicMaterial({ color: '#ffd873', toneMapped: false }),
    );
    const rays = add(
      gradientRing(0.14 * R, 0.36 * R, '#ffb84d', '#000000', 0.1, 0.4),
      glow('#ffffff', true),
      3,
    );
    rays.rotation.x = Math.PI / 2;
    const moon = add(
      new SphereGeometry(0.12 * R, 24, 16),
      new MeshBasicMaterial({ color: '#dfe6ff', toneMapped: false }),
    );
    const shine = add(gradientRing(0.115 * R, 0.24 * R, '#5a6cc0', '#000000'), glow('#ffffff', true), 3);
    shine.rotation.x = Math.PI / 2;
    const far = 1.04 * R;
    pose = (u, night) => {
      const k = Math.max(1e-4, within(0, 0.1, 0.9, 1, u));
      // One whole turn: the sun (at night the moon) starts high, sets, and is back where it was.
      const a = Math.PI * (night ? 1.5 : 0.5) - smooth(0.04, 0.96, u) * Math.PI * 2;
      sun.position.set(Math.cos(a) * far, Math.sin(a) * far, -0.3 * R);
      moon.position.set(-Math.cos(a) * far, -Math.sin(a) * far, -0.3 * R);
      rays.position.copy(sun.position);
      shine.position.copy(moon.position);
      for (const o of [sun, rays, moon, shine]) o.scale.setScalar(k);
    };
  } else if (kind === 'meteors') {
    // Points along +Y: the thin end trails behind.
    const tail = many(
      new ConeGeometry(0.028 * R, 0.8 * R, 6, 1).translate(0, 0.4 * R, 0),
      glow('#ffb066'),
      METEORS.length,
    );
    const head = many(new OctahedronGeometry(0.045 * R, 0), glow('#fff4dc'), METEORS.length);
    const flash = many(
      gradientRing(0.1 * R, 0.2 * R, '#ffcf8a', '#000000', 0, 0, 32),
      glow('#ffffff', true),
      METEORS.length,
    );
    const up = new Vector3(0, 1, 0);
    pose = (u) => {
      METEORS.forEach((m, i) => {
        const fall = (u - (m.lands - 0.12)) / 0.12;
        if (fall > 0 && fall < 1) {
          v.copy(m.to)
            .multiplyScalar(R * 1.02)
            .addScaledVector(m.from, (1 - fall) * 1.3 * R);
          q.setFromUnitVectors(up, m.from);
          const k = Math.min(1, fall * 5);
          tail.setMatrixAt(i, m4.compose(v, q, s.set(k, Math.min(1, (1 - fall) * 3 + 0.2), k)));
          head.setMatrixAt(i, m4.compose(v, q, s.set(k, k, k)));
        } else {
          tail.setMatrixAt(i, zero);
          head.setMatrixAt(i, zero);
        }
        const after = (u - m.lands) / 0.1;
        if (after > 0 && after < 1) {
          // A ring of light runs outwards on the ground and thins away.
          const k = 0.4 + 1.3 * after;
          v.copy(m.to).multiplyScalar(R * 1.03);
          flash.setMatrixAt(i, m4.compose(v, q.setFromUnitVectors(up, m.to), s.set(k, k, k)));
          flash.setColorAt(i, new Color().setScalar((1 - after) * (1 - after)));
        } else flash.setMatrixAt(i, zero);
      });
      for (const o of [tail, head, flash]) o.instanceMatrix.needsUpdate = true;
      if (flash.instanceColor) flash.instanceColor.needsUpdate = true;
    };
  } else if (kind === 'fireworks') {
    const sparks = many(new OctahedronGeometry(1, 0), glow(), BURSTS.length * SPARKS);
    const rockets = many(new OctahedronGeometry(1, 0), glow('#ffe2a8'), BURSTS.length);
    const golden = Math.PI * (3 - Math.sqrt(5));
    const color = new Color();
    const base = BURSTS.map(
      (_, b) => new Color(['#ffd166', ...pal, '#7bdff2', '#ff8fab'][b % (pal.length + 3)]),
    );
    // Dark palette colours would be dark sparks: keep the hue, lift the light.
    for (const c of base) {
      const hsl = { h: 0, s: 0, l: 0 };
      c.getHSL(hsl);
      c.setHSL(hsl.h, Math.max(0.7, hsl.s), Math.max(0.6, hsl.l));
    }
    pose = (u) => {
      BURSTS.forEach((b, j) => {
        const rise = (u - (b.when - 0.13)) / 0.13;
        if (rise > 0 && rise < 1) {
          const from = 0.7;
          v.copy(b.at).multiplyScalar(R * (from + (1 - from) * (1 - (1 - rise) * (1 - rise))));
          rockets.setMatrixAt(j, m4.compose(v, q.identity(), s.set(0.013 * R, 0.05 * R, 0.013 * R)));
        } else rockets.setMatrixAt(j, zero);
        const t = (u - b.when) / 0.24;
        for (let i = 0; i < SPARKS; i++) {
          const k = j * SPARKS + i;
          if (t <= 0 || t >= 1) {
            sparks.setMatrixAt(k, zero);
            continue;
          }
          const y = 1 - (2 * (i + 0.5)) / SPARKS;
          const r = Math.sqrt(1 - y * y);
          const a = golden * i + (seed % 7);
          // Out fast, slowing down, then sinking.
          const out = b.size * R * (1 - Math.pow(1 - t, 3)) * (0.85 + 0.15 * rnd(`${j}:${i}`));
          v.set(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(out);
          v.addScaledVector(b.at, R).y -= 0.16 * R * t * t;
          const z = 0.028 * R * (1 - t * 0.6);
          sparks.setMatrixAt(k, m4.compose(v, q.identity(), s.set(z, z, z)));
          const twinkle = t > 0.5 ? 0.6 + 0.4 * Math.sin(u * 160 + i * 2) : 1;
          sparks.setColorAt(k, color.copy(base[j]!).multiplyScalar((1 - t * t) * twinkle));
        }
      });
      for (const o of [sparks, rockets]) o.instanceMatrix.needsUpdate = true;
      if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    };
  } else if (kind === 'card-out') {
    facing = true;
    const w = 0.62 * R;
    const h = 0.86 * R;
    const round = (x: number, y: number, r: number) =>
      new Shape()
        .moveTo(-x + r, -y)
        .lineTo(x - r, -y)
        .quadraticCurveTo(x, -y, x, -y + r)
        .lineTo(x, y - r)
        .quadraticCurveTo(x, y, x - r, y)
        .lineTo(-x + r, y)
        .quadraticCurveTo(-x, y, -x, y - r)
        .lineTo(-x, -y + r)
        .quadraticCurveTo(-x, -y, -x + r, -y);
    const flat = (color: string) => new MeshBasicMaterial({ color, side: DoubleSide });
    const card = new Group();
    object.add(card);
    const layer = (g: BufferGeometry, m: Material, z: number, y = 0) => {
      const mesh = new Mesh(g, m);
      mesh.position.set(0, y, z);
      card.add(mesh);
    };
    // A paper card: edge, sky, a little planet with its ring, three lines of writing.
    layer(new ShapeGeometry(round(w, h, 0.09 * R)), flat('#f3ead7'), 0);
    layer(new ShapeGeometry(round(w * 0.88, h * 0.6, 0.05 * R)), flat('#1a1d38'), 0.004 * R, h * 0.27);
    const disc = gradientRing(0, 0.24 * R, pal[0]!, pal[0]!);
    layer(
      disc.rotateX(Math.PI / 2),
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
      0.008 * R,
      h * 0.27,
    );
    const band = gradientRing(0.3 * R, 0.35 * R, pal[1] ?? '#ffd166', pal[1] ?? '#ffd166');
    layer(
      band
        .rotateX(Math.PI / 2)
        .scale(1, 0.3, 1)
        .rotateZ(0.3),
      new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
      0.012 * R,
      h * 0.27,
    );
    [0.8, 0.6, 0.7].forEach((k, i) =>
      layer(
        new ShapeGeometry(round(w * k, 0.018 * R, 0.01 * R)),
        flat('#b9a98c'),
        0.004 * R,
        -h * (0.5 + 0.15 * i),
      ),
    );
    pose = (u) => {
      const k = Math.max(1e-4, within(0.1, 0.26, 0.6, 0.78, u));
      // It shakes harder and harder until the planet pops out of it, then falls back.
      const shake = smooth(0.3, 0.5, u) * (1 - smooth(0.5, 0.56, u));
      card.scale.setScalar(k);
      card.rotation.set(0, (1 - smooth(0.1, 0.3, u)) * Math.PI, Math.sin(u * 150) * 0.09 * shake);
      card.position.set(0, 0, -smooth(0.5, 0.62, u) * 1.1 * R);
    };
  }
  if (!pose) return null;
  let triangles = 0;
  object.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    mesh.name = 'event-prop';
    mesh.castShadow = false;
    mesh.userData.castShadow = false;
    mesh.userData.noExport = true;
    const g = mesh.geometry;
    const count = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    triangles += count * ((mesh as InstancedMesh).isInstancedMesh ? (mesh as InstancedMesh).count : 1);
  });
  const run = pose;
  run(0.5, false);
  return {
    object,
    triangles,
    facing,
    place(u, night = false) {
      object.visible = u > 0 && u < 1;
      if (object.visible) run(u, night);
    },
    dispose() {
      object.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as Material).dispose();
        if ((mesh as InstancedMesh).isInstancedMesh) (mesh as InstancedMesh).dispose();
      });
      object.removeFromParent();
    },
  };
}
