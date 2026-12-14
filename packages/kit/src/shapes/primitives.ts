/**
 * Primitive shapes. Every edge is bevelled or rounded on purpose: sharp CG edges are what
 * make procedural objects look cheap. All sizes are in planet units (hull radius ≈ 0.95,
 * smallest useful detail ≈ 0.006).
 */
import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  LatheGeometry,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  ccw,
  distanceToOutline,
  pointCount,
  pointInPolygon,
  resample,
  perimeter,
  type Outline,
} from './outline';
import { delaunay } from './triangulate';

/** A box with rounded edges. */
export function roundedBox(w: number, h: number, d: number, radius = 0.006, segments = 2): BufferGeometry {
  const r = Math.min(radius, w / 2, h / 2, d / 2) * 0.999;
  return new RoundedBoxGeometry(w, h, d, segments, r);
}

/** Options of `roundedCylinder()`: radii, height, bevel and segments. */
export interface CylinderOptions {
  radiusTop: number;
  radiusBottom?: number;
  height: number;
  /** Rounded edge radius (default 0.005). */
  bevel?: number;
  radial?: number;
  /** Leave the top open (pipes, cups). */
  openTop?: boolean;
  /** Leave the bottom open: for a part whose base is hidden against another (a clock face). */
  openBottom?: boolean;
}

/** A cylinder or cone with rounded rims, built as a lathe so the rims catch light. */
export function roundedCylinder(o: CylinderOptions): BufferGeometry {
  const rt = o.radiusTop;
  const rb = o.radiusBottom ?? o.radiusTop;
  const h = o.height;
  const b = Math.min(o.bevel ?? 0.005, rt * 0.5, rb * 0.5, h * 0.25);
  const prof: number[] = [];
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    for (let i = 0; i <= 3; i++) {
      const a = a0 + ((a1 - a0) * i) / 3;
      prof.push(cx + Math.cos(a) * b, cy + Math.sin(a) * b);
    }
  };
  if (!o.openBottom) prof.push(0, -h / 2);
  arc(rb - b, -h / 2 + b, -Math.PI / 2, 0);
  arc(rt - b, h / 2 - b, 0, Math.PI / 2);
  if (!o.openTop) prof.push(0, h / 2);
  return lathe(prof, { segments: o.radial ?? 32 });
}

/** Spins a profile [r0, y0, r1, y1, …] around the y axis. */
export function lathe(profile: Outline, o: { segments?: number } = {}): BufferGeometry {
  const pts: Vector2[] = [];
  for (let i = 0; i + 1 < profile.length; i += 2)
    pts.push(new Vector2(Math.max(0, profile[i]!), profile[i + 1]));
  const g = new LatheGeometry(pts, o.segments ?? 32);
  g.computeVertexNormals();
  return g;
}

/** Options of `extrudeOutline()`: depth and bevel. */
export interface ExtrudeOptions {
  depth: number;
  /** Bevel size (default 0.004). 0 = sharp paper-like edge. */
  bevel?: number;
  bevelSegments?: number;
  curveSegments?: number;
  /** Optional holes, each an outline. */
  holes?: Outline[];
}

function toShape(o: Outline): Shape {
  const c = ccw(o);
  const s = new Shape();
  s.moveTo(c[0]!, c[1]!);
  for (let i = 2; i + 1 < c.length; i += 2) s.lineTo(c[i]!, c[i + 1]!);
  s.closePath();
  return s;
}

/**
 * Thickens a flat outline (drawn silhouette, sign, gear) into a solid with bevelled edges,
 * centred on z = 0. Material groups: 0 = faces, 1 = sides.
 */
export function extrudeOutline(outline: Outline, o: ExtrudeOptions): BufferGeometry {
  const shape = toShape(outline);
  for (const hole of o.holes ?? []) {
    // Holes run clockwise: walk the counter-clockwise outline backwards.
    const hc = ccw(hole);
    const p = new Shape();
    const last = pointCount(hc) - 1;
    p.moveTo(hc[last * 2]!, hc[last * 2 + 1]!);
    for (let i = last - 1; i >= 0; i--) p.lineTo(hc[i * 2]!, hc[i * 2 + 1]!);
    p.closePath();
    shape.holes.push(p);
  }
  const bevel = o.bevel ?? 0.004;
  const depth = Math.max(1e-4, o.depth - bevel * 2);
  const g = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: o.bevelSegments ?? 2,
    curveSegments: o.curveSegments ?? 8,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Options of `tube()`: radius and segments. */
export interface TubeOptions {
  radius: number;
  radialSegments?: number;
  /** Segments along the path (default: from length). */
  segments?: number;
  closed?: boolean;
  /** Path tension, 0 = straight between points, 0.5 = smooth (default). */
  tension?: number;
}

/** A pipe or cable along points [x0, y0, z0, x1, …]. */
export function tube(points: readonly number[], o: TubeOptions): BufferGeometry {
  const v: Vector3[] = [];
  for (let i = 0; i + 2 < points.length; i += 3) v.push(new Vector3(points[i], points[i + 1], points[i + 2]));
  const curve = new CatmullRomCurve3(v, o.closed ?? false, 'catmullrom', o.tension ?? 0.5);
  const segs = o.segments ?? Math.max(8, Math.round(curve.getLength() / (o.radius * 1.5)));
  return new TubeGeometry(curve, Math.min(400, segs), o.radius, o.radialSegments ?? 10, o.closed ?? false);
}

/** Options of `inflate()`: puffiness and detail. */
export interface InflateOptions {
  /** Puffiness: height of the front at the thickest point, relative to the shape's inner radius (default 0.8). */
  puff?: number;
  /** Back side height relative to the front (default 0.6; 0 = flat back). */
  back?: number;
  /** Approximate number of outline points (default from size, 48–160). */
  detail?: number;
}

/**
 * Inflates a drawn outline into a soft, rounded body (like blowing up a balloon shaped as the
 * drawing), in the spirit of Igarashi's Teddy and Monster Mash. The outline is in the xy
 * plane; the result is closed and watertight, centred on z = 0.
 */
export function inflate(outline: Outline, o: InflateOptions = {}): BufferGeometry {
  const per = perimeter(outline);
  const count = Math.round(Math.min(160, Math.max(48, o.detail ?? 96)));
  const ring = ccw(resample(outline, count));
  const n = pointCount(ring);
  const step = per / n;

  // Interior points on a hex grid, kept away from the edge so triangles stay well shaped.
  const pts = ring.slice();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, ring[i * 2]!);
    maxX = Math.max(maxX, ring[i * 2]!);
    minY = Math.min(minY, ring[i * 2 + 1]!);
    maxY = Math.max(maxY, ring[i * 2 + 1]!);
  }
  const dy = step * 0.866;
  for (let y = minY + dy / 2, row = 0; y < maxY; y += dy, row++) {
    for (let x = minX + (row % 2) * step * 0.5; x < maxX; x += step) {
      if (pointInPolygon(x, y, ring) && distanceToOutline(x, y, ring) > step * 0.6) pts.push(x, y);
    }
  }
  // Triangulate; an edge between two rim points that are not neighbours (a chord across a
  // narrow part) would pinch the front and back together, so split chords and try again.
  let inside: number[] = [];
  for (let pass = 0; pass < 4; pass++) {
    const tris = delaunay(pts);
    inside = [];
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t]!;
      const b = tris[t + 1]!;
      const c = tris[t + 2]!;
      const cx = (pts[a * 2]! + pts[b * 2]! + pts[c * 2]!) / 3;
      const cy = (pts[a * 2 + 1]! + pts[b * 2 + 1]! + pts[c * 2 + 1]!) / 3;
      if (pointInPolygon(cx, cy, ring)) inside.push(a, b, c);
    }
    const chords = new Set<string>();
    for (let t = 0; t < inside.length; t += 3) {
      for (let e = 0; e < 3; e++) {
        const a = inside[t + e]!;
        const b = inside[t + ((e + 1) % 3)]!;
        if (a >= n || b >= n) continue;
        const d = Math.abs(a - b);
        if (d === 1 || d === n - 1) continue;
        chords.add(a < b ? `${a},${b}` : `${b},${a}`);
      }
    }
    if (!chords.size) break;
    for (const k of chords) {
      const [a, b] = k.split(',').map(Number) as [number, number];
      pts.push((pts[a * 2]! + pts[b * 2]!) / 2, (pts[a * 2 + 1]! + pts[b * 2 + 1]!) / 2);
    }
  }
  const total = pts.length / 2;

  // Height from distance to the edge, with a round (circular) profile.
  const dist = new Float32Array(total);
  let dmax = 1e-9;
  for (let i = n; i < total; i++) {
    dist[i] = distanceToOutline(pts[i * 2]!, pts[i * 2 + 1]!, ring);
    dmax = Math.max(dmax, dist[i]!);
  }
  const H = dmax * (o.puff ?? 0.8);
  const backK = o.back ?? 0.6;
  const z = (i: number) => {
    const t = Math.min(1, dist[i]! / dmax);
    return H * Math.sqrt(1 - (1 - t) * (1 - t));
  };

  // Front vertices 0..total-1, back vertices total..2*total-1 except the shared rim.
  const pos = new Float32Array(total * 2 * 3);
  const uv = new Float32Array(total * 2 * 2);
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  for (let i = 0; i < total; i++) {
    const x = pts[i * 2]!;
    const y = pts[i * 2 + 1]!;
    const zz = i < n ? 0 : z(i);
    pos.set([x, y, zz], i * 3);
    pos.set([x, y, -zz * backK], (total + i) * 3);
    uv.set([(x - minX) / w, (y - minY) / h], i * 2);
    uv.set([1 - (x - minX) / w, (y - minY) / h], (total + i) * 2);
  }
  const index: number[] = [];
  const back = (i: number) => (i < n ? i : total + i); // rim vertices are shared
  for (let t = 0; t < inside.length; t += 3) {
    const a = inside[t]!;
    const b = inside[t + 1]!;
    const c = inside[t + 2]!;
    index.push(a, b, c);
    index.push(back(a), back(c), back(b));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(index);
  // Back copies of rim vertices are never indexed (the rim is shared), so they cost nothing.
  g.computeVertexNormals();
  return g;
}

/** Options of `paperCut()`: paper thickness and fold. */
export interface PaperOptions {
  /** Paper thickness (default 0.006). */
  thickness?: number;
  /** Bend along x: positive curls the edges towards +z (default 0.15). */
  curl?: number;
}

/**
 * A paper cut-out: the drawing as a thin card with a slight curl. Material groups:
 * 0 = faces (printed side), 1 = cut edge (paper white).
 */
export function paperCut(outline: Outline, o: PaperOptions = {}): BufferGeometry {
  const g = extrudeOutline(outline, { depth: o.thickness ?? 0.006, bevel: 0, curveSegments: 4 });
  const curl = o.curl ?? 0.15;
  if (curl) {
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const half = Math.max(1e-6, (bb.max.x - bb.min.x) / 2);
    const cx = (bb.max.x + bb.min.x) / 2;
    const p = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getX(i) - cx) / half;
      p.setZ(i, p.getZ(i) + curl * half * t * t * 0.5);
    }
    g.computeVertexNormals();
  }
  return g;
}
