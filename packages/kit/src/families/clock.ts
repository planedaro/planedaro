/**
 * Clock: a clock tower (square shaft, clock head with faces front and back, pyramid roof,
 * turning brass gears on the side) or a street clock on a post. Hands and gears move; the
 * faces glow softly at night. Local space: y up, front +z.
 */
import {
  CircleGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three';
import { extrudeOutline, boxUV } from '../shapes/index';
import {
  box,
  cyl,
  gearOutline,
  mark,
  moving,
  pyramid,
  type FamilyBuilder,
  type FamilyContext,
} from './parts';

/** A clock face of radius `fr` in face space (z out), with ticks, bezel and moving hands. */
function face(c: FamilyContext, fr: number, roman: boolean, minuteSpeed: number): Group {
  const g = new Group();
  // A flat dial: its edge is under the bezel and its back against the clock body, so a disc
  // is all that shows.
  const disc = new Mesh(new CircleGeometry(fr, 28), c.face);
  disc.position.z = 0.0025;
  g.add(disc);
  const bezel = new Mesh(new TorusGeometry(fr, Math.max(0.002, fr * 0.07), 6, 28), c.mats.trim);
  bezel.position.z = 0.0025;
  g.add(bezel);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const x = Math.sin(a) * fr * 0.78;
    const y = Math.cos(a) * fr * 0.78;
    if (roman) {
      const t = box(c.ink, k % 3 === 0 ? fr * 0.09 : fr * 0.045, fr * 0.2, 0.0015, x, y, 0.0032, 0.0004);
      t.rotation.z = -a;
      g.add(t);
    } else {
      const dot = new Mesh(new IcosahedronGeometry(k % 3 === 0 ? fr * 0.07 : fr * 0.045, 0), c.ink);
      dot.position.set(x, y, 0.0028);
      g.add(dot);
    }
  }
  const hand = (len: number, width: number, speed: number, z: number) => {
    const hg = new Group();
    hg.add(box(c.ink, width, len, 0.0014, 0, len * 0.4, 0, 0.0004));
    hg.position.z = z;
    hg.rotation.z = -c.rng.next() * Math.PI * 2;
    return moving(hg, { axis: 'z', speed });
  };
  g.add(hand(fr * 0.5, fr * 0.09, minuteSpeed / 12, 0.0036));
  g.add(hand(fr * 0.78, fr * 0.06, minuteSpeed, 0.0046));
  const cap = new Mesh(new SphereGeometry(fr * 0.07, 8, 6), c.mats.trim);
  cap.position.z = 0.005;
  g.add(cap);
  return g;
}

function gear(mat: Material, teeth: number, ro: number, speed: number): Group {
  const hole: number[] = [];
  for (let i = 0; i < 16; i++)
    hole.push(Math.cos((i / 16) * Math.PI * 2) * ro * 0.22, Math.sin((i / 16) * Math.PI * 2) * ro * 0.22);
  const g = new Group();
  g.add(
    new Mesh(
      boxUV(extrudeOutline(gearOutline(teeth, ro), { depth: 0.007, bevel: 0.0015, holes: [hole] }), 0.2),
      mat,
    ),
  );
  return moving(g, { axis: 'z', speed }) as Group;
}

/** Builds one clock from its checked params and colours (a family builder). */
export const buildClock: FamilyBuilder = (p, c) => {
  const g = new Group();
  const s = p.size as number;
  const roman = p.face === 'roman';
  const { trim, stone, metal } = c.mats;
  const wallMat: Material = p.wall === 'brick' ? c.mats.wall : c.mats.wallAlt;
  // Minute hand: a slow, readable turn (one lap in ~40 s at tempo 0.5).
  const minute = -(Math.PI * 2) / 40;
  const lights: Vector3[] = [];

  if (p.kind === 'tower') {
    const w = 0.085 * s;
    const shaft = 0.26 * s;
    const head = 0.105 * s;
    const base = 0.02;
    g.add(box(stone, w + 0.024, base, w + 0.024, 0, base / 2, 0, 0.003));
    g.add(box(wallMat, w, shaft, w, 0, base + shaft / 2, 0, c.style.bevel));
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        g.add(
          box(stone, 0.011, shaft, 0.011, (sx * w) / 2, base + shaft / 2, (sz * w) / 2, 0.002, [
            sx > 0 ? 'nx' : 'px',
            sz > 0 ? 'nz' : 'pz',
            'ny',
          ]),
        );
    for (const t of [0.35, 0.62]) {
      g.add(box(stone, 0.02, 0.04, 0.008, 0, base + shaft * t, w / 2 + 0.001, 0.0015));
      g.add(
        box(
          c.rng.chance(0.6) ? c.glass : c.darkGlass,
          0.012,
          0.032,
          0.006,
          0,
          base + shaft * t,
          w / 2 + 0.003,
          0.001,
        ),
      );
    }
    const hy = base + shaft + head / 2;
    g.add(box(c.mats.wallAlt, head, head, head, 0, hy, 0, c.style.bevel));
    for (const y of [hy - head / 2, hy + head / 2])
      g.add(box(trim, head + 0.012, 0.008, head + 0.012, 0, y, 0, 0.002));
    for (const turn of [0, Math.PI]) {
      const f = face(c, head * 0.37, roman, minute);
      f.rotation.y = turn;
      f.position.set(Math.sin(turn) * (head / 2 + 0.003), hy, Math.cos(turn) * (head / 2 + 0.003));
      g.add(f);
    }
    const roof = pyramid(metal, head + 0.018, head + 0.018, 0.075 * s);
    roof.position.y = hy + head / 2 + 0.004;
    g.add(roof);
    g.add(cyl(trim, { radiusTop: 0.0035, height: 0.04, radial: 8 }, 0, hy + head / 2 + 0.075 * s + 0.016, 0));
    const ball = new Mesh(new SphereGeometry(0.007, 12, 8), trim);
    ball.position.y = hy + head / 2 + 0.075 * s + 0.04;
    g.add(ball);
    if (p.gear) {
      const ro = w * 0.42;
      const big = gear(trim, 12, ro, (c.style.motion.gear * Math.PI * 2) / 2);
      big.rotation.y = Math.PI / 2;
      big.position.set(w / 2 + 0.006, base + shaft * 0.8, 0);
      g.add(big);
      if (c.style.detail > 0.5) {
        const r2 = ro * 0.55;
        const small = gear(c.mats.metal, 7, r2, -((c.style.motion.gear * Math.PI * 2) / 2) * (12 / 7));
        small.rotation.y = Math.PI / 2;
        small.position.set(w / 2 + 0.006, base + shaft * 0.8 - (ro + r2) * 0.86, 0);
        g.add(small);
      }
    }
  } else {
    const h = 0.15 * s;
    const head = 0.048 * s;
    g.add(cyl(stone, { radiusTop: 0.018, height: 0.016, radial: 12, bevel: 0.002 }, 0, 0.008, 0));
    g.add(
      cyl(
        trim,
        { radiusTop: 0.0045, radiusBottom: 0.006, height: h, radial: 10, bevel: 0.001 },
        0,
        0.016 + h / 2,
        0,
      ),
    );
    const hy = 0.016 + h + head / 2;
    g.add(box(metal, head, head, head * 0.6, 0, hy, 0, 0.003));
    for (const turn of [0, Math.PI]) {
      const f = face(c, head * 0.38, roman, minute);
      f.rotation.y = turn;
      f.position.set(0, hy, Math.cos(turn) * (head * 0.3 + 0.002));
      g.add(f);
    }
    const roof = pyramid(trim, head + 0.008, head * 0.6 + 0.008, 0.02 * s);
    roof.position.y = hy + head / 2;
    g.add(roof);
    lights.push(new Vector3(0, hy + head / 2 + 0.03 * s, 0));
  }
  mark(g, 'light', lights);
  return g;
};
