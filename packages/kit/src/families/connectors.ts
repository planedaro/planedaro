/**
 * Connectors besides the pipe: a fence and a bridge between two objects. Like pipes they are
 * built in planet space from `ctx.ends`, follow their ends when those move, and are not built
 * when the ends are too close or too far apart (see `connectorEnds`).
 */
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { boxUV, tube } from '../shapes/index';
import { box, cyl, overGround, standAt, type FamilyBuilder, type FamilyContext } from './parts';

/** Great-circle path between the two ends, and helpers to stand parts on it. */
function path(c: FamilyContext) {
  const a = c.ends![0].clone().normalize();
  const b = c.ends![1].clone().normalize();
  const span = a.angleTo(b);
  const at = (t: number) => {
    if (span < 1e-6) return a.clone();
    const s = Math.sin(span);
    return a
      .clone()
      .multiplyScalar(Math.sin((1 - t) * span) / s)
      .addScaledVector(b, Math.sin(t * span) / s)
      .normalize();
  };
  const length = span * c.radius;
  return { a, b, at, length };
}

function stand(g: Group, o: Group | Mesh, v: Vector3, c: FamilyContext, lift = 0): void {
  g.add(standAt(c, o, v, lift));
}

/**
 * How far the ground's own height is under a bridge at `t` (0..1): the straight line between its two
 * banks, never under the land in between. The hull radius on a plain ball.
 */
function banks(c: FamilyContext, at: (t: number) => Vector3): (t: number) => number {
  const land = c.ground;
  if (!land) return () => c.radius;
  const r = (v: Vector3) => land.radius([v.x, v.y, v.z]);
  const a = r(at(0));
  const b = r(at(1));
  return (t) => Math.max(a + (b - a) * t, r(at(t)));
}

/** Builds one fence from its checked params and colours (a family builder). */
export const buildFence: FamilyBuilder = (p, c) => {
  const g = new Group();
  if (!c.ends) return g;
  const h = p.height as number;
  const kind = p.kind as string;
  const { wood, trim, metal, stone } = c.mats;
  const { at, length } = path(c);
  const step = kind === 'wire' ? 0.045 : kind === 'rail' ? 0.024 : 0.009;
  const n = Math.max(2, Math.round(length / step) + 1);
  const postH = kind === 'wire' ? h * 1.5 : h;
  for (let i = 0; i < n; i++) {
    const v = at(i / (n - 1));
    const post = new Group();
    const big = kind !== 'picket' || i === 0 || i === n - 1;
    if (kind === 'wire')
      post.add(
        cyl(
          wood,
          { radiusTop: 0.0014, radiusBottom: 0.0018, height: postH, radial: 6, openBottom: true },
          0,
          postH / 2,
          0,
        ),
      );
    else
      post.add(
        box(
          wood,
          big ? 0.0034 : 0.0024,
          postH + (big ? 0.002 : 0),
          big ? 0.0034 : 0.0024,
          0,
          (postH + (big ? 0.002 : 0)) / 2,
          0,
          0,
          ['ny'],
        ),
      );
    if (big && kind !== 'wire') post.add(box(stone, 0.005, 0.003, 0.005, 0, 0.0015, 0, 0, ['ny']));
    stand(g, post, v, c, -0.001);
  }
  // Rails or wires along the posts, in planet space.
  const lines = kind === 'wire' ? [0.6, 0.95] : kind === 'rail' ? [0.35, 0.8] : [0.3, 0.75];
  const segs = Math.max(6, Math.round(length / 0.01));
  for (const f of lines) {
    const pts: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      // Wires sag a little between posts.
      const sag = kind === 'wire' ? 0.004 * Math.abs(Math.sin(t * (n - 1) * Math.PI)) : 0;
      const v = overGround(c, at(t), postH * f - sag - 0.001);
      pts.push(v.x, v.y, v.z);
    }
    const r = kind === 'wire' ? 0.0004 : 0.0011;
    g.add(
      new Mesh(
        tube(pts, { radius: r, radialSegments: kind === 'wire' ? 3 : 4, segments: segs, tension: 0.1 }),
        kind === 'wire' ? metal : kind === 'rail' ? wood : trim,
      ),
    );
  }
  return g;
};

/**
 * A deck strip along the path: a box section (top, sides, bottom) whose height above the
 * ground is `height(t)`, `w` wide and `t` thick, with closed ends.
 */
function deck(
  c: FamilyContext,
  w: number,
  thick: number,
  height: (t: number) => number,
  segs: number,
  offset = 0,
): BufferGeometry {
  const { at } = path(c);
  const base = banks(c, at);
  const pos: number[] = [];
  const ring: Vector3[][] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const up = at(t);
    const ahead = at(Math.min(1, t + 0.001))
      .sub(at(Math.max(0, t - 0.001)))
      .normalize();
    const across = new Vector3().crossVectors(ahead, up).normalize();
    const side = across.clone().multiplyScalar(w / 2);
    const top = up
      .clone()
      .multiplyScalar(base(t) + height(t))
      .addScaledVector(across, offset);
    const bot = up
      .clone()
      .multiplyScalar(base(t) + height(t) - thick)
      .addScaledVector(across, offset);
    // Corners: top left, top right, bottom right, bottom left (looking along the path).
    ring.push([top.clone().sub(side), top.clone().add(side), bot.clone().add(side), bot.clone().sub(side)]);
  }
  // Wound so every face points out of the strip (ahead × across points down, hence c before b).
  const quad = (a: Vector3, b: Vector3, cc: Vector3, d: Vector3) => {
    pos.push(a.x, a.y, a.z, cc.x, cc.y, cc.z, b.x, b.y, b.z);
    pos.push(a.x, a.y, a.z, d.x, d.y, d.z, cc.x, cc.y, cc.z);
  };
  for (let i = 0; i < segs; i++) {
    const p0 = ring[i]!;
    const p1 = ring[i + 1]!;
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      quad(p0[k]!, p1[k]!, p1[k2]!, p0[k2]!);
    }
  }
  const first = ring[0]!;
  const last = ring[segs]!;
  quad(first[0]!, first[1]!, first[2]!, first[3]!);
  quad(last[3]!, last[2]!, last[1]!, last[0]!);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return boxUV(geo, 0.12);
}

/** Builds one bridge from its checked params and colours (a family builder). */
export const buildBridge: FamilyBuilder = (p, c) => {
  const g = new Group();
  if (!c.ends) return g;
  const w = p.width as number;
  const arch = p.arch as number;
  const { wood, stone, trim } = c.mats;
  const { at, length } = path(c);
  const bank = banks(c, at);
  const height = (t: number) => 0.004 + arch * Math.sin(Math.PI * t);
  const segs = Math.max(8, Math.round(length / 0.01));
  g.add(new Mesh(deck(c, w, 0.004, height, segs), wood));
  const solid = p.rail === 'solid';
  if (solid) {
    // Low stone walls on both sides of the deck.
    for (const side of [-1, 1])
      g.add(
        new Mesh(
          deck(c, 0.0026, 0.009, (t) => height(t) + 0.009, segs, (side * (w - 0.0026)) / 2),
          stone,
        ),
      );
  } else {
    // Posts and a hand rail on each side.
    const posts = Math.max(3, Math.round(length / 0.02) + 1);
    for (const s of [-1, 1]) {
      const rail: number[] = [];
      for (let i = 0; i < posts; i++) {
        const t = i / (posts - 1);
        const up = at(t);
        const ahead = at(Math.min(1, t + 0.001))
          .sub(at(Math.max(0, t - 0.001)))
          .normalize();
        const side = new Vector3()
          .crossVectors(ahead, up)
          .normalize()
          .multiplyScalar((s * (w - 0.002)) / 2);
        const base = up
          .clone()
          .multiplyScalar(bank(t) + height(t))
          .add(side);
        const post = cyl(trim, { radiusTop: 0.0008, height: 0.012, radial: 4 });
        post.position.copy(base).addScaledVector(up, 0.006);
        post.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), up);
        g.add(post);
        const top = base.clone().addScaledVector(up, 0.012);
        rail.push(top.x, top.y, top.z);
      }
      g.add(new Mesh(tube(rail, { radius: 0.0009, radialSegments: 4, segments: segs, tension: 0.3 }), trim));
    }
  }
  // Stone piers where the bridge meets the ground.
  for (const t of [0, 1]) {
    const pier = new Group();
    pier.add(
      cyl(
        stone,
        {
          radiusTop: w * 0.55,
          radiusBottom: w * 0.62,
          height: 0.008,
          radial: 10,
          bevel: 0.001,
          openBottom: true,
        },
        0,
        0.004,
        0,
      ),
    );
    stand(g, pier, at(t), c, -0.002);
  }
  return g;
};
