/**
 * Things that travel: wagon, balloon, boat. They stand still on a planet (a show action or a
 * motion can move them). Local space: y up, front +z.
 */
import { BufferAttribute, Group, Mesh, TorusGeometry, Vector3, type Material } from 'three';
import { boxUV, extrudeOutline, resample } from '../shapes/index';
import { box, cyl, mark, radialOf, type FamilyBuilder, type FamilyContext } from './parts';
import { gored } from './structures';

/** A spoked wheel of radius `r` facing ±x, centred at (x, y, z). */
function wheel(c: FamilyContext, r: number, x: number, y: number, z: number, spokes: boolean): Group {
  const g = new Group();
  const { metal, wood, trim } = c.mats;
  if (spokes) {
    const rim = new Mesh(new TorusGeometry(r - 0.0012, 0.0012, 5, radialOf(c, 16)), metal);
    rim.rotation.y = Math.PI / 2;
    g.add(rim);
    for (let i = 0; i < 4; i++) {
      const s = box(wood, 0.0012, r * 2 - 0.002, 0.0012, 0, 0, 0, 0);
      s.rotation.x = (i / 4) * Math.PI;
      g.add(s);
    }
  } else
    g.add(
      cyl(metal, { radiusTop: r, height: 0.003, radial: radialOf(c, 14), bevel: 0.0008 }).rotateZ(
        Math.PI / 2,
      ),
    );
  // Hub only on spoked wheels: on a solid disc it would run through the disc, half hidden.
  if (spokes) g.add(cyl(trim, { radiusTop: r * 0.28, height: 0.004, radial: 8 }).rotateZ(Math.PI / 2));
  g.position.set(x, y, z);
  return g;
}

/** Builds one wagon from its checked params and colours (a family builder). */
export const buildWagon: FamilyBuilder = (p, c) => {
  const g = new Group();
  const L = p.length as number;
  const kind = p.kind as string;
  const { wood, metal, wall, roof, trim, stone } = c.mats;
  const W = L * 0.52;
  if (kind === 'rail') {
    // A short piece of track: sleepers and two rails, and a riveted ore wagon on it.
    const track = L * 1.3;
    for (let i = 0; i < 5; i++)
      g.add(box(wood, W * 1.3, 0.002, 0.005, 0, 0.001, -track / 2 + (track * (i + 0.5)) / 5, 0, ['ny']));
    for (const x of [-1, 1]) g.add(box(metal, 0.0016, 0.002, track, (x * W) / 2.4, 0.003, 0, 0));
    const r = 0.0055;
    // The body rides just above the wheels (not over them) so no wheel runs inside it.
    for (const x of [-1, 1])
      for (const z of [-1, 1]) g.add(wheel(c, r, (x * W) / 2.4, 0.004 + r, (z * L) / 3.2, false));
    const body = box(metal, W, L * 0.36, L * 0.86, 0, 0.004 + r * 2.1 + L * 0.18, 0, 0.0015);
    g.add(body);
    g.add(box(stone, W * 0.84, 0.004, L * 0.74, 0, 0.004 + r * 2.1 + L * 0.36, 0, 0.0015));
    const rivets: Vector3[] = [];
    for (const z of [-0.3, 0, 0.3])
      for (const x of [-1, 1])
        rivets.push(new Vector3((x * W) / 2 + x * 0.0004, 0.004 + r * 2.1 + L * 0.3, z * L));
    mark(g, 'rivet', rivets);
    return g;
  }
  const r = kind === 'cart' ? L * 0.2 : L * 0.12;
  const deck = r + 0.003;
  if (kind === 'cart') {
    // Open bed on two big spoked wheels, shafts forward.
    g.add(box(wood, W, 0.003, L * 0.7, 0, deck, -L * 0.08, 0.001));
    for (const x of [-1, 1])
      g.add(box(wood, 0.0022, 0.009, L * 0.7, (x * (W - 0.0022)) / 2, deck + 0.006, -L * 0.08, 0));
    g.add(box(wood, W, 0.009, 0.0022, 0, deck + 0.006, -L * 0.43 + 0.0011, 0));
    g.add(box(wood, W, 0.009, 0.0022, 0, deck + 0.006, L * 0.27 - 0.0011, 0));
    for (const x of [-1, 1]) g.add(wheel(c, r, x * (W / 2 + 0.003), r, -L * 0.08, true));
    for (const x of [-1, 1]) {
      const shaft = box(wood, 0.0018, 0.0018, L * 0.42, (x * W) / 3, deck - 0.004, L * 0.42, 0);
      shaft.rotation.x = 0.28;
      g.add(shaft);
    }
    return g;
  }
  // Caravan: a little house on four wheels with a rounded roof and a stove pipe.
  const H = L * 0.42;
  g.add(box(wall, W, H, L * 0.8, 0, deck + H / 2, 0, 0.0015));
  const roofR = W * 0.56;
  const vault = cyl(
    roof,
    { radiusTop: roofR, height: L * 0.86, radial: radialOf(c, 16), bevel: 0.001 },
    0,
    deck + H,
    0,
  );
  vault.rotation.x = Math.PI / 2;
  vault.scale.set(1, 1, 0.55);
  g.add(vault);
  // Door at the back with steps, a window on each side.
  g.add(box(wood, W * 0.4, H * 0.7, 0.002, 0, deck + H * 0.35, -L * 0.4 - 0.001, 0));
  g.add(box(wood, W * 0.4, 0.002, 0.008, 0, deck * 0.5, -L * 0.4 - 0.004, 0));
  for (const x of [-1, 1]) {
    g.add(box(trim, 0.002, H * 0.36, L * 0.22, (x * W) / 2, deck + H * 0.6, L * 0.12, 0));
    g.add(box(c.glass, 0.002, H * 0.28, L * 0.17, (x * W) / 2 + x * 0.0008, deck + H * 0.6, L * 0.12, 0));
  }
  for (const x of [-1, 1])
    for (const z of [-1, 1]) g.add(wheel(c, r, x * (W / 2 + 0.002), r, (z * L) / 3.4, true));
  const pipeY = deck + H + roofR * 0.4;
  g.add(cyl(metal, { radiusTop: 0.0018, height: 0.012, radial: 6 }, W * 0.2, pipeY + 0.004, L * 0.25));
  mark(g, 'steam', [new Vector3(W * 0.2, pipeY + 0.011, L * 0.25)]);
  return g;
};

/** Builds one balloon from its checked params and colours (a family builder). */
export const buildBalloon: FamilyBuilder = (p, c) => {
  const g = new Group();
  const r = p.size as number;
  const lift = p.float as number;
  const { roof, wallAlt, wood, trim, stone } = c.mats;
  const segs = radialOf(c, 20);
  // Envelope, top to bottom: crown, the widest belt, then in to the mouth.
  const prof: number[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = (Math.PI / 2) * (1 - i / 6);
    prof.push(Math.cos(a) * r, r * 1.05 + Math.sin(a) * r);
  }
  prof.push(r * 0.82, r * 0.5, r * 0.5, r * 0.15, r * 0.24, 0);
  const env = gored(prof, segs < 12 ? segs : 10, roof, wallAlt, segs);
  const base = lift + 0.012 + 0.012;
  env.position.y = base;
  g.add(env);
  // Basket and the ropes up to the mouth.
  const b = 0.012;
  g.add(box(wood, b, 0.01, b, 0, lift + 0.005, 0, 0.0012));
  g.add(box(trim, b + 0.001, 0.0016, b + 0.001, 0, lift + 0.0102, 0, 0));
  const ropeTo = (x: number, z: number, x2: number, y2: number, z2: number) => {
    const a = new Vector3(x, lift + 0.01, z);
    const e = new Vector3(x2, y2, z2);
    const m = cyl(trim, { radiusTop: 0.0004, height: a.distanceTo(e), radial: 3 });
    m.position.copy(a).add(e).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), e.clone().sub(a).normalize());
    g.add(m);
  };
  for (const x of [-1, 1])
    for (const z of [-1, 1]) ropeTo((x * b) / 2, (z * b) / 2, x * r * 0.17, base + 0.001, z * r * 0.17);
  // A tether down to a stake, so it does not drift off.
  const stake = new Vector3(r * 0.5, 0, r * 0.3);
  g.add(box(stone, 0.006, 0.004, 0.006, stake.x, 0.002, stake.z, 0.001, ['ny']));
  const top = new Vector3(b / 2, lift + 0.002, b / 2);
  const tether = cyl(trim, { radiusTop: 0.0004, height: top.distanceTo(stake), radial: 3 });
  tether.position.copy(top).add(stake).multiplyScalar(0.5);
  tether.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), top.clone().sub(stake).normalize());
  g.add(tether);
  mark(g, 'light', [new Vector3(0, lift + 0.018, 0)]);
  return g;
};

/** A boat hull `L` long, `W` wide and `H` deep: a pointed outline lifted into a V. */
function hull(mat: Material, L: number, W: number, H: number, stern: number): Mesh {
  const pts: number[] = [];
  // Top view, x along the length (bow at +x), y across.
  const n = 10;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = -L / 2 + t * L;
    const half =
      (W / 2) *
      (t < 0.55
        ? Math.max(stern, Math.sqrt(1 - ((0.55 - t) / 0.55) ** 2 * (1 - stern * stern)))
        : Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2)));
    pts.push(x, half);
  }
  for (let i = n - 1; i >= 0; i--) pts.push(pts[i * 2]!, -pts[i * 2 + 1]!);
  // Drop the doubled bow point.
  const outline = resample(pts.slice(0, -2), 44);
  const geo = extrudeOutline(outline, { depth: H, bevel: 0 });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const lo = geo.boundingBox!.min.y;
  const hi = geo.boundingBox!.max.y;
  const pos = geo.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - lo) / (hi - lo);
    pos.setXYZ(i, pos.getX(i) * (0.82 + 0.18 * t), pos.getY(i) - lo, pos.getZ(i) * (0.38 + 0.62 * t));
  }
  geo.computeVertexNormals();
  return new Mesh(boxUV(geo, 0.2), mat);
}

/** Builds one boat from its checked params and colours (a family builder). */
export const buildBoat: FamilyBuilder = (p, c) => {
  const g = new Group();
  const L = p.length as number;
  const kind = p.kind as string;
  const { wood, wallAlt, trim, metal, roof } = c.mats;
  const W = L * (kind === 'steamer' ? 0.34 : 0.4);
  const H = L * 0.16;
  const body = hull(kind === 'steamer' ? metal : wood, L, W, H, kind === 'rowboat' ? 0.55 : 0.4);
  body.rotation.y = -Math.PI / 2; // bow to the front (+z)
  g.add(body);
  // A rail of trim along the gunwale.
  g.add(box(trim, W * 0.06, 0.0014, L * 0.6, 0, H + 0.0007, -L * 0.04, 0));
  if (kind === 'rowboat') {
    for (const z of [-0.18, 0.12]) g.add(box(wood, W * 0.84, 0.0018, 0.005, 0, H * 0.8, z * L, 0));
    for (const x of [-1, 1]) {
      const oar = cyl(
        wood,
        { radiusTop: 0.0007, height: L * 0.6, radial: 5 },
        x * W * 0.28,
        H + 0.002,
        -L * 0.02,
      );
      oar.rotation.set(Math.PI / 2, 0, 0);
      oar.rotation.y = x * 0.12;
      g.add(oar);
    }
  } else if (kind === 'sailboat') {
    const mh = L * 0.95;
    g.add(
      cyl(wood, { radiusTop: 0.0012, radiusBottom: 0.0018, height: mh, radial: 6 }, 0, H + mh / 2, L * 0.08),
    );
    const boom = cyl(
      wood,
      { radiusTop: 0.0009, height: L * 0.46, radial: 5 },
      0,
      H + 0.008,
      L * 0.08 - L * 0.23,
    );
    boom.rotation.x = Math.PI / 2;
    g.add(boom);
    const sail = new Mesh(
      boxUV(extrudeOutline([0, 0, L * 0.44, 0, 0, mh * 0.86], { depth: 0.0012, bevel: 0 }), 0.15),
      wallAlt,
    );
    sail.rotation.y = Math.PI / 2;
    sail.position.set(0, H + 0.009, L * 0.08 - 0.001);
    g.add(sail);
    g.add(box(roof, 0.0012, 0.006, 0.01, 0, H + mh - 0.003, L * 0.08 - 0.006, 0));
  } else {
    // Steamer: a cabin with lit windows and a banded funnel that smokes.
    const cl = L * 0.36;
    g.add(box(wallAlt, W * 0.62, H * 0.9, cl, 0, H + H * 0.45, -L * 0.06, 0.0012, ['ny']));
    g.add(box(roof, W * 0.7, 0.002, cl * 1.1, 0, H + H * 0.9 + 0.001, -L * 0.06, 0.0008));
    for (const x of [-1, 1])
      for (let i = 0; i < 3; i++)
        g.add(
          box(
            c.glass,
            0.001,
            H * 0.3,
            cl * 0.16,
            x * W * 0.31 + x * 0.0004,
            H + H * 0.5,
            -L * 0.06 - cl * 0.3 + i * cl * 0.3,
            0,
          ),
        );
    const fy = H + H * 0.9;
    g.add(
      cyl(
        metal,
        { radiusTop: W * 0.12, height: H * 1.3, radial: radialOf(c, 12), bevel: 0.001 },
        0,
        fy + H * 0.65,
        -L * 0.05,
      ),
    );
    g.add(
      cyl(
        trim,
        { radiusTop: W * 0.13, height: H * 0.22, radial: radialOf(c, 12) },
        0,
        fy + H * 1.1,
        -L * 0.05,
      ),
    );
    mark(g, 'steam', [new Vector3(0, fy + H * 1.32, -L * 0.05)]);
  }
  return g;
};
