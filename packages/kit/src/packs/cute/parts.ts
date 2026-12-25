/** Small helpers the cute pack's builders share: outlines, icing, and the colour an object picks. */
import { Group, Mesh, TorusGeometry, type Material, type Object3D } from 'three';
import type { Params } from '../../mixer/families';
import type { MaterialRole } from '../../mixer/styles';
import { cyl, radialOf, spun, type FamilyContext } from '../../families/parts';
import { ell } from '../../families/creatures';
import { boxUV, extrudeOutline, tube } from '../../shapes/index';

/** The `flavour` parameter: which of the style's colours an object is made in. */
export const FLAVOURS = ['berry', 'sky', 'lemon', 'mint', 'lilac', 'cream'] as const;

const ROLE_OF: Record<string, MaterialRole> = {
  berry: 'roof',
  sky: 'metal',
  lemon: 'trim',
  mint: 'foliage',
  lilac: 'stone',
  cream: 'wallAlt',
};

/** The role that takes a flavoured object's own colour (`PackFamily.main`). */
export const FLAVOUR_ROLE: MaterialRole = 'roof';

/** The material of a flavoured object. Its own colour or material, when set, wins. */
export function flavour(p: Params, c: FamilyContext): Material {
  const own = c.node.colors.main || c.node.material;
  return c.mats[own ? FLAVOUR_ROLE : (ROLE_OF[p.flavour as string] ?? FLAVOUR_ROLE)];
}

/** The `i`-th of the pack's sweet colours, for things made of many (blocks, balloons, rainbows). */
export function nth(c: FamilyContext, i: number): Material {
  const roles: MaterialRole[] = ['roof', 'trim', 'metal', 'foliage', 'stone', 'wall'];
  return c.mats[roles[((i % roles.length) + roles.length) % roles.length]!];
}

/** A flat shape standing up (heart, star, gear), `d` thick, centred at (x, y, z). */
export function slab(mat: Material, outline: number[], d: number, x = 0, y = 0, z = 0): Mesh {
  const g = extrudeOutline(outline, { depth: d, bevel: d * 0.22, bevelSegments: 1 });
  g.clearGroups();
  const m = new Mesh(boxUV(g, 0.25), mat);
  m.position.set(x, y, z);
  return m;
}

/** A heart, `r` from its middle to its sides, its tip down. */
export function heart(r: number, n = 22): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = Math.sin(a);
    const x = 16 * s * s * s;
    const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    out.push((x / 16) * r, ((y + 2.5) / 16) * r);
  }
  return out;
}

/** A star with `points` rounded-off points, outer radius `r`. */
export function star(r: number, points = 5, inner = 0.52): number[] {
  const out: number[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const q = i % 2 ? r * inner : r;
    out.push(Math.sin(a) * q, Math.cos(a) * q);
  }
  return out;
}

/** A ring (torus), flat on the ground or standing up facing +z. */
export function ring(
  mat: Material,
  r: number,
  thick: number,
  o: {
    x?: number;
    y?: number;
    z?: number;
    flat?: boolean;
    radial?: number;
    segs?: number;
    arc?: number;
  } = {},
): Mesh {
  const g = new TorusGeometry(r, thick, o.radial ?? 8, o.segs ?? 20, o.arc ?? Math.PI * 2);
  if (o.flat) g.rotateX(Math.PI / 2);
  const m = new Mesh(boxUV(g, 0.15), mat);
  m.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
  return m;
}

/** A bent rod through points (planet units). */
export function rod(mat: Material, points: number[], r: number, segments = 10, radial = 6): Mesh {
  return new Mesh(tube(points, { radius: r, radialSegments: radial, segments }), mat);
}

/** Icing on a round cake of radius `r` at height `y`: a soft lid with drips down the side. */
export function icing(
  c: FamilyContext,
  mat: Material,
  r: number,
  y: number,
  h: number,
  drips: number,
): Group {
  const g = new Group();
  g.add(
    spunAt(
      mat,
      [0, h, r * 0.8, h, r * 1.0, h * 0.72, r * 1.05, h * 0.3, r * 1.02, 0, r * 0.9, -h * 0.12],
      y,
      radialOf(c, 20),
    ),
  );
  for (let i = 0; i < drips; i++) {
    const a = ((i + 0.25 + c.rng.next() * 0.5) / drips) * Math.PI * 2;
    const len = h * (0.7 + c.rng.next() * 0.9);
    g.add(
      ell(mat, r * 0.13, len, r * 0.13, Math.sin(a) * r * 0.96, y - len * 0.35, Math.cos(a) * r * 0.96, 0),
    );
  }
  return g;
}

/** A turned part (profile top to bottom) standing at height `y`. */
export function spunAt(mat: Material, profile: number[], y: number, segments: number): Mesh {
  const m = spun(mat, profile, segments);
  m.position.y = y;
  return m;
}

/** A plain upright rod: a lollipop's stick, a candle. */
export function stick(mat: Material, r: number, h: number, x = 0, y = 0, z = 0, radial = 8): Mesh {
  return cyl(mat, { radiusTop: r, height: h, radial, bevel: r * 0.3 }, x, y + h / 2, z);
}

/** A little face on the front (+z) of a round toy: two eyes, a smile, rosy cheeks. */
export function smile(c: FamilyContext, g: Object3D, w: number, y: number, z: number): void {
  for (const s of [-1, 1]) {
    g.add(ell(c.ink, w * 0.14, w * 0.18, w * 0.08, s * w * 0.42, y + w * 0.18, z, 0));
    g.add(ell(c.mats.roof, w * 0.16, w * 0.1, w * 0.06, s * w * 0.72, y - w * 0.08, z - w * 0.06, 0));
  }
  g.add(
    rod(
      c.ink,
      [-w * 0.24, y - w * 0.02, z, 0, y - w * 0.18, z + w * 0.04, w * 0.24, y - w * 0.02, z],
      w * 0.045,
      6,
      4,
    ),
  );
}
