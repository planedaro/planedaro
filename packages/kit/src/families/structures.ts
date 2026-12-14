/**
 * Structures: tent, greenhouse, windmill, stairs. Bigger than street furniture, smaller than a
 * house. Local space: y up, front +z.
 */
import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, tube } from '../shapes/index';
import {
  box,
  cyl,
  dome,
  mark,
  moving,
  pyramid,
  radialOf,
  spun,
  type FamilyBuilder,
  type FamilyContext,
} from './parts';

/**
 * A turned shape cut into `gores` slices that alternate between two materials (striped canvas).
 * The profile runs top to bottom with falling height.
 */
export function gored(profile: number[], gores: number, a: Material, b: Material, segs: number): Group {
  // Alternating coloured panels. All panels of one colour go into ONE mesh: each panel alone is
  // a thin open strip (no inside), but the panels of one colour together wrap the axis, so the
  // mesh as a whole still faces outward and needs no hidden side walls.
  const g = new Group();
  const pts: Vector2[] = [];
  for (let i = 0; i + 1 < profile.length; i += 2)
    pts.push(new Vector2(Math.max(0, profile[i]!), profile[i + 1]));
  const per = Math.max(1, Math.round(segs / gores));
  const span = (Math.PI * 2) / gores;
  for (const [odd, mat] of [
    [0, a],
    [1, b],
  ] as const) {
    const parts: BufferGeometry[] = [];
    for (let i = odd; i < gores; i += 2)
      parts.push(new LatheGeometry([...pts].reverse(), per, i * span, span));
    if (!parts.length) continue;
    const geo = mergeGeometries(parts);
    for (const q of parts) q.dispose();
    g.add(new Mesh(boxUV(geo, 0.25), mat));
  }
  return g;
}

/** Builds one tent from its checked params and colours (a family builder). */
export const buildTent: FamilyBuilder = (p, c) => {
  const g = new Group();
  const r = p.size as number;
  const kind = p.kind as string;
  const { roof, wallAlt, wood, trim } = c.mats;
  const segs = radialOf(c, 24);
  const gores = segs < 12 ? segs : 8;
  let top: number;
  if (kind === 'stall') {
    // A market stall: counter, four posts and a striped sloping awning.
    const w = r * 1.5;
    const d = r * 0.9;
    const H = r * 0.95;
    g.add(box(wood, w * 0.92, H * 0.38, d * 0.5, 0, H * 0.19, d * 0.18, 0.0015, ['ny']));
    g.add(box(wallAlt, w * 0.94, 0.003, d * 0.56, 0, H * 0.38 + 0.0015, d * 0.18, 0.001));
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        g.add(
          box(
            wood,
            0.003,
            z > 0 ? H : H * 1.15,
            0.003,
            (x * w) / 2,
            (z > 0 ? H : H * 1.15) / 2,
            (z * d) / 2,
            0,
            ['ny'],
          ),
        );
    const strips = 6;
    for (let i = 0; i < strips; i++) {
      const s = box(
        i % 2 ? wallAlt : roof,
        w / strips + 0.0005,
        0.002,
        d * 1.12,
        -w / 2 + (w * (i + 0.5)) / strips,
        H * 1.08,
        0,
        0,
      );
      s.rotation.x = 0.16;
      g.add(s);
    }
    top = H * 1.15;
  } else if (kind === 'dome') {
    const prof: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = (Math.PI / 2) * (1 - i / 8);
      prof.push(Math.cos(a) * r, Math.sin(a) * r * 0.82);
    }
    g.add(gored(prof, gores, roof, wallAlt, segs));
    top = r * 0.82;
  } else {
    const h = r * 1.35;
    g.add(
      gored([0, h, r * 0.3, h * 0.66, r * 0.78, h * 0.2, r, 0.004, r * 0.98, 0], gores, roof, wallAlt, segs),
    );
    top = h;
  }
  if (kind !== 'stall') {
    // A dark door flap at the front and a ring of pegs.
    g.add(box(c.ink, r * 0.36, r * 0.5, 0.002, 0, r * 0.25, r * (kind === 'dome' ? 0.93 : 0.86), 0));
    g.add(cyl(trim, { radiusTop: 0.0018, height: 0.014, radial: 6 }, 0, top + 0.006, 0));
  }
  if (p.flag) {
    g.add(cyl(trim, { radiusTop: 0.0009, height: 0.022, radial: 5 }, 0, top + 0.011, 0));
    const f = box(roof, 0.012, 0.007, 0.001, 0.006, top + 0.018, 0, 0);
    g.add(f);
  }
  return g;
};

/** Builds one greenhouse from its checked params and colours (a family builder). */
export const buildGreenhouse: FamilyBuilder = (p, c) => {
  const g = new Group();
  const w = p.width as number;
  const L = p.length as number;
  const { metal, wall, trim } = c.mats;
  const base = 0.008;
  const wallH = 0.03;
  const rise = w * 0.32;
  // Low brick plinth, glass walls lit from inside at night.
  g.add(box(wall, w, base, L, 0, base / 2, 0, 0.0015, ['ny']));
  g.add(box(c.glass, w - 0.003, wallH, L - 0.003, 0, base + wallH / 2, 0, 0, ['ny', 'py']));
  const ribs = Math.max(3, Math.round(L / 0.028));
  const frame = (x: number, z: number, h: number) =>
    g.add(box(metal, 0.0024, h, 0.0024, x, base + h / 2, z, 0, ['ny']));
  for (let i = 0; i <= ribs; i++) {
    const z = -L / 2 + (L * i) / ribs;
    frame(-w / 2, z, wallH);
    frame(w / 2, z, wallH);
  }
  for (const x of [-w / 2 + w / 3, w / 2 - w / 3]) frame(x, L / 2, wallH);
  for (const x of [-1, 1]) g.add(box(metal, 0.003, 0.0026, L + 0.002, (x * w) / 2, base + wallH, 0, 0));
  const top = base + wallH;
  if (p.roof === 'arch') {
    const r = w / 2 - 0.0015;
    const seg = radialOf(c, 24);
    // Half a tube along z (thetaStart π/2 puts it above the walls once turned), squashed to the rise.
    const vault = new Mesh(
      boxUV(new CylinderGeometry(r, r, L - 0.003, seg, 1, true, Math.PI / 2, Math.PI), 0.25),
      c.glass,
    );
    vault.rotation.x = Math.PI / 2;
    vault.scale.set(1, 1, rise / r);
    vault.position.y = top;
    g.add(vault);
    // Gable ends: half discs of glass, each facing out.
    for (const z of [-1, 1]) {
      const end = new Mesh(new CircleGeometry(r, seg, 0, Math.PI), c.glass);
      end.scale.set(1, rise / r, 1);
      end.position.set(0, top, (z * (L - 0.003)) / 2);
      if (z < 0) end.rotation.y = Math.PI;
      g.add(end);
    }
    // Ribs are half-round bands lying ON the glass: a full tube would be half inside the vault.
    for (let i = 0; i <= ribs; i++)
      g.add(new Mesh(ribBand(r, rise, top, -L / 2 + (L * i) / ribs, 0.0014), metal));
  } else {
    const slope = Math.atan2(rise, w / 2);
    const len = Math.hypot(w / 2, rise);
    for (const x of [-1, 1]) {
      const pane = box(c.glass, len, 0.002, L - 0.003, (x * w) / 4, top + rise / 2, 0, 0);
      pane.rotation.z = x * -slope;
      g.add(pane);
      for (let i = 0; i <= ribs; i++) {
        const rib = box(
          metal,
          len + 0.002,
          0.0024,
          0.0024,
          (x * w) / 4,
          top + rise / 2 + 0.0015,
          -L / 2 + (L * i) / ribs,
          0,
        );
        rib.rotation.z = x * -slope;
        g.add(rib);
      }
    }
    // Gable ends.
    for (const z of [-1, 1]) {
      const gable = pyramid(c.glass, w - 0.003, 0.002, rise);
      gable.position.set(0, top, (z * (L - 0.003)) / 2);
      gable.scale.z = 1;
      g.add(gable);
    }
    g.add(box(trim, 0.004, 0.004, L + 0.004, 0, top + rise + 0.001, 0, 0));
  }
  // Door frame at the front.
  g.add(box(metal, 0.016, 0.026, 0.003, 0, base + 0.013, L / 2, 0, ['ny']));
  g.add(box(trim, 0.0016, 0.004, 0.002, 0.005, base + 0.013, L / 2 + 0.002, 0));
  return g;
};

/**
 * A half-round band over an elliptic arch (half-axes r across, rise up) at depth z: the outer
 * half of a tube of radius `t`, its flat side on the arch. 3 × 16 quads, all facing out.
 */
function ribBand(r: number, rise: number, y: number, z: number, t: number): BufferGeometry {
  const steps = 16;
  const around = 3;
  const pos: number[] = [];
  const ring: Vector3[][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * i) / steps;
    const p = new Vector3(Math.cos(a) * r, y + Math.sin(a) * rise, z);
    const nrm = new Vector3(Math.cos(a) / r, Math.sin(a) / rise, 0).normalize();
    const row: Vector3[] = [];
    for (let k = 0; k <= around; k++) {
      const b = (Math.PI * k) / around;
      row.push(
        p
          .clone()
          .addScaledVector(new Vector3(0, 0, 1), Math.cos(b) * t)
          .addScaledVector(nrm, Math.sin(b) * t),
      );
    }
    ring.push(row);
  }
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < around; k++) {
      const q = [ring[i]![k]!, ring[i + 1]![k]!, ring[i + 1]![k + 1]!, ring[i]![k + 1]!];
      const mid = new Vector3(
        Math.cos((Math.PI * (i + 0.5)) / steps) * r,
        y + Math.sin((Math.PI * (i + 0.5)) / steps) * rise,
        z,
      );
      const centre = q[0]!.clone().add(q[1]!).add(q[2]!).add(q[3]!).multiplyScalar(0.25);
      const n = q[1]!.clone().sub(q[0]!).cross(q[3]!.clone().sub(q[0]!));
      const tris =
        n.dot(centre.sub(mid)) >= 0
          ? [q[0], q[1], q[2], q[0], q[2], q[3]]
          : [q[0], q[2], q[1], q[0], q[3], q[2]];
      for (const v of tris) pos.push(v!.x, v!.y, v!.z);
    }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return boxUV(geo, 0.25);
}

/** Builds one windmill from its checked params and colours (a family builder). */
export const buildWindmill: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const L = p.sail as number;
  const n = p.sails as number;
  const stone = p.body === 'stone';
  const { wall, wood, roof, wallAlt, trim } = c.mats;
  const rb = 0.03;
  const rt = 0.02;
  const body = stone ? wall : wood;
  // Open at the top (the cap covers it) with a small rounded foot: no rim hidden under the cap.
  g.add(spun(body, [rt, h, rb, 0.002, rb - 0.002, 0], radialOf(c, stone ? 20 : 8), true));
  // A gallery ring halfway up on the wooden smock mill.
  if (!stone) {
    g.add(cyl(wood, { radiusTop: rb * 1.08, height: 0.004, radial: radialOf(c, 8) }, 0, h * 0.42, 0));
  }
  const cap = stone
    ? dome(roof, rt * 1.12, 6, radialOf(c, 20))
    : spun(roof, [0, rt * 1.6, rt * 1.18, 0], radialOf(c, 8));
  cap.position.y = h;
  g.add(cap);
  // Door and two windows on the front.
  const zf = (y: number) => rb + (rt - rb) * (y / h);
  g.add(box(wood, 0.014, 0.024, 0.006, 0, 0.012, zf(0.012) - 0.001, 0.0015, ['ny']));
  const lights: Vector3[] = [];
  for (const t of [0.5, 0.75]) {
    const y = h * t;
    g.add(box(trim, 0.011, 0.014, 0.004, 0, y, zf(y) - 0.0005, 0.001));
    g.add(box(c.glass, 0.008, 0.011, 0.004, 0, y, zf(y) + 0.0008, 0.0008, ['nz']));
  }
  // The sails turn around the hub at the front of the cap.
  const hubZ = rt * 1.05 + 0.006;
  const hubY = h + rt * 0.25;
  // The axle starts at the cap's surface (a longer one would run inside the cap).
  g.add(
    cyl(trim, { radiusTop: 0.0028, height: 0.007, radial: 8 }, 0, hubY, hubZ - 0.0035).rotateX(Math.PI / 2),
  );
  const sails = new Group();
  for (let i = 0; i < n; i++) {
    const arm = new Group();
    arm.add(box(wood, L, 0.0028, 0.0028, L / 2, 0, 0, 0));
    arm.add(box(wallAlt, L * 0.72, L * 0.22, 0.0012, L * 0.6, L * 0.12, 0, 0));
    // Lattice bars across the sail.
    for (let k = 0; k < 4; k++)
      arm.add(box(wood, 0.0014, L * 0.24, 0.0016, L * (0.28 + k * 0.21), L * 0.12, 0.0012, 0));
    arm.rotation.z = (i / n) * Math.PI * 2;
    sails.add(arm);
  }
  sails.add(cyl(trim, { radiusTop: 0.0045, height: 0.004, radial: 8 }).rotateX(Math.PI / 2));
  sails.position.set(0, hubY, hubZ);
  sails.rotation.z = c.rng.next();
  g.add(moving(sails, { axis: 'z', speed: 0.6 }));
  mark(g, 'light', lights);
  return g;
};

function rail(c: FamilyContext, g: Group, pts: Vector3[]): void {
  const flat: number[] = [];
  for (const v of pts) flat.push(v.x, v.y + 0.012, v.z);
  g.add(
    new Mesh(
      tube(flat, { radius: 0.0009, radialSegments: 5, segments: Math.min(40, pts.length * 3), tension: 0.2 }),
      c.mats.trim,
    ),
  );
  for (const v of pts)
    g.add(cyl(c.mats.trim, { radiusTop: 0.0007, height: 0.012, radial: 4 }, v.x, v.y + 0.006, v.z));
}

/** Builds one stairs from its checked params and colours (a family builder). */
export const buildStairs: FamilyBuilder = (p, c) => {
  const g = new Group();
  const h = p.height as number;
  const { stone, wood, trim } = c.mats;
  const rise = 0.0075;
  const steps = Math.max(4, Math.round(h / rise));
  const H = steps * rise;
  const lights: Vector3[] = [];
  if (p.kind === 'spiral') {
    const r = 0.022;
    g.add(
      cyl(
        stone,
        { radiusTop: 0.004, height: H + 0.004, radial: radialOf(c, 10), openBottom: true },
        0,
        (H + 0.004) / 2,
        0,
      ),
    );
    const pts: Vector3[] = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2 * 1.1;
      const s = box(wood, r, 0.003, 0.009, 0, (i + 1) * rise - 0.0015, 0, 0);
      s.geometry.translate(r / 2, 0, 0);
      s.rotation.y = -a;
      g.add(s);
      if (p.rail) pts.push(new Vector3(Math.cos(a) * (r - 0.002), (i + 1) * rise, Math.sin(a) * (r - 0.002)));
    }
    g.add(cyl(stone, { radiusTop: r * 0.7, height: 0.003, radial: radialOf(c, 14) }, 0, H + 0.0015, 0));
    if (pts.length) rail(c, g, pts);
    g.add(cyl(trim, { radiusTop: 0.0012, height: 0.018, radial: 6 }, 0, H + 0.012, 0));
    lights.push(new Vector3(0, H + 0.022, 0));
  } else {
    const w = 0.022;
    const tread = 0.0085;
    const z0 = -((steps - 1) * tread) / 2 - 0.008;
    for (let i = 0; i < steps; i++) {
      const sh = (i + 1) * rise;
      g.add(box(stone, w, sh, tread, 0, sh / 2, -z0 - i * tread - tread / 2 + 0.0, 0, ['ny']));
    }
    // A landing at the top, with a lamp post.
    const zl = -z0 - steps * tread - 0.008;
    g.add(box(stone, w, H, 0.016, 0, H / 2, zl, 0.001, ['ny']));
    g.add(cyl(trim, { radiusTop: 0.0012, height: 0.024, radial: 6 }, w / 2 - 0.003, H + 0.012, zl));
    lights.push(new Vector3(w / 2 - 0.003, H + 0.027, zl));
    if (p.rail)
      for (const x of [-1, 1]) {
        const pts: Vector3[] = [];
        for (let i = 0; i < steps; i += 2)
          pts.push(new Vector3((x * (w - 0.003)) / 2, (i + 1) * rise, -z0 - i * tread - tread / 2));
        pts.push(new Vector3((x * (w - 0.003)) / 2, H, zl));
        rail(c, g, pts);
      }
  }
  mark(g, 'light', lights);
  return g;
};
