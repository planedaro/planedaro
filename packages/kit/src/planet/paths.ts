/**
 * Draws a planet's roads, trails and rivers (K12c) as thin ribbons that lie on the hull.
 *
 * Why ribbons and not paint on the hull: the hull texture repeats around the planet
 * (`StyleSpec.hullRepeat`), so a road painted on it would show up in other places too, and painting
 * is slow on computers without a GPU. Ribbons stay sharp up close and go into a GLB as they are.
 *
 * Every ribbon of every path is merged into two meshes, so all paths together add two draw calls:
 *  - the ground: roads, trails, the edge band of every path, the bridges where a road crosses a
 *    river and the lamp posts along roads,
 *  - the water: rivers and the ponds they end in. While the planet plays, the water flows (its
 *    texture slides along the river); a still planet costs no frames.
 * Lamp posts carry a bulb: the planet's night lights (`craft/light.ts`) light them at night.
 *
 * The ribbons follow the hull's real surface, also on styles with a few flat facets (a cut-crystal
 * ball): every vertex is lifted from the facet under it, not from the round sphere.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  Vector3,
} from 'three';
import type { PlanetRecipe } from '../core/recipe';
import { HULL_RADIUS } from '../mixer/mix';
import {
  LAMP_EVERY,
  MAX_LAMPS,
  PATH_STEP,
  WATER_KINDS,
  densify,
  pathCrossings,
  pondEnds,
  resolvePath,
} from '../mixer/paths';
import { mix, parseHex, toHex } from '../materials/color';
import type { Vec3 } from '../core/sphere';
import type { Surface } from '../mixer/surface';
import { landWater } from './ground';

/** Colours of the built-in kinds: the path and its edge band. */
export const PATH_COLORS: Record<string, { main: string; edge: string }> = {
  road: { main: '#5b5650', edge: '#b9ad97' },
  trail: { main: '#a27e57', edge: '#76704a' },
  river: { main: '#3c7fae', edge: '#cbb88b' },
};
/** Height of each kind above the ground (planet units): roads over trails over rivers. */
const LIFT: Record<string, number> = { road: 0.003, trail: 0.0024, river: 0.0016 };
/** Extra width of the edge band on each side (planet units). */
const EDGE: Record<string, number> = { road: 0.0022, trail: 0.0018, river: 0.003 };

/** The planet's paths, built: add `object` to the planet; `lamps` are bulb positions for the night lights. */
export interface BuiltPaths {
  object: Group;
  triangles: number;
  /** Where lamp bulbs go (planet space): hand them to the night lights. */
  lamps: Vector3[];
  /** True when there is water that flows while the planet plays. */
  flowing: boolean;
  /** Moves the water on by `dt` seconds. */
  update(dt: number): void;
  dispose(): void;
}

/** Options of `buildPaths()`: the hull's facets, so ribbons lie on them. */
export interface PathBuildOptions {
  /** Segments around of the hull sphere (its `SphereGeometry` has half as many rows). */
  hullSegments: number;
  /** True when the hull is drawn with flat facets. */
  flat: boolean;
  /** 0.4: the ground of a planet with a form or terrain, and where its drawn mesh lies. */
  surface?: Surface;
  drawn?: (v: Vec3) => number;
}

/**
 * Distance from the centre to the hull's real surface along unit direction `d`: the hull is a
 * convex polyhedron (a `SphereGeometry`), so the surface is the nearest of the two facet planes of
 * the grid quad that `d` points into.
 */
export function hullSurface(d: Vector3, segments: number, radius = HULL_RADIUS): number {
  const ws = segments;
  const hs = Math.round(segments / 2);
  let phi = Math.atan2(d.z, -d.x);
  if (phi < 0) phi += Math.PI * 2;
  const theta = Math.acos(Math.max(-1, Math.min(1, d.y)));
  const ix = Math.min(ws - 1, Math.floor((phi / (Math.PI * 2)) * ws));
  const iy = Math.min(hs - 1, Math.floor((theta / Math.PI) * hs));
  const vert = (x: number, y: number) => {
    const u = (x / ws) * Math.PI * 2;
    const v = (y / hs) * Math.PI;
    return new Vector3(
      -radius * Math.cos(u) * Math.sin(v),
      radius * Math.cos(v),
      radius * Math.sin(u) * Math.sin(v),
    );
  };
  let best = radius;
  let found = false;
  // The facet edges are straight chords, not the grid's lines of latitude, so a direction near a
  // row's edge can meet the neighbouring row's facet: test the 3 × 3 quads around it. Every facet
  // plane supports the convex hull, so the nearest crossing among them is the surface.
  for (let dy = -1; dy <= 1; dy++) {
    const y = iy + dy;
    if (y < 0 || y >= hs) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const x = (ix + dx + ws) % ws;
      const a = vert(x + 1, y);
      const b = vert(x, y);
      const c = vert(x, y + 1);
      const e = vert(x + 1, y + 1);
      for (const [p0, p1, p2] of [
        [a, b, e],
        [b, c, e],
      ] as const) {
        const n = new Vector3().subVectors(p1, p0).cross(new Vector3().subVectors(p2, p0));
        if (n.lengthSq() < 1e-14) continue; // a pole's degenerate triangle
        const nd = n.dot(d);
        if (nd <= 1e-12) continue;
        const t = n.dot(p0) / nd;
        if (t > 0 && (!found || t < best)) {
          best = t;
          found = true;
        }
      }
    }
  }
  return found ? best : radius;
}

/** Vertex data the ribbons, boxes and discs are collected into. */
class Sink {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  get count() {
    return this.pos.length / 3;
  }
  vertex(p: Vector3, n: Vector3, c: Color, u: number, v: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  /** Adds a geometry (positions, normals; its own uv ignored) in one colour. */
  geometry(g: BufferGeometry, m: Matrix4, c: Color) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const base = this.count;
    const nm = new Matrix4().extractRotation(m);
    const v = new Vector3();
    const w = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      w.fromBufferAttribute(n, i).applyMatrix4(nm).normalize();
      this.vertex(v, w, c, 0, 0);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }
  build(): BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
  get triangles() {
    return this.idx.length / 3;
  }
}

/** A soft streaked water texture (computed, no canvas): lighter streaks that slide along the river. */
function waterTexture(): DataTexture {
  const w = 64;
  const h = 16;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // Two streak bands, a little offset per row, so the water seems to ripple as it moves.
      const s =
        0.5 + 0.5 * Math.sin(((x + (y % 4) * 3) / w) * Math.PI * 6) * Math.sin((y / h) * Math.PI * 2 + 1.3);
      const k = 205 + Math.round(50 * s * s);
      data[i] = data[i + 1] = data[i + 2] = k;
      data[i + 3] = 255;
    }
  const t = new DataTexture(data, w, h);
  t.wrapS = RepeatWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Builds the paths of a validated recipe, or null when it has none. */
export function buildPaths(recipe: PlanetRecipe, opts: PathBuildOptions): BuiltPaths | null {
  const paths = recipe.paths ?? [];
  if (!paths.length) return null;
  const R = HULL_RADIUS;
  const nodes = recipe.nodes;
  const ground = new Sink();
  const water = new Sink();
  const extra = opts.flat ? 0.0016 : opts.drawn ? 0.0006 : 0;
  const lamps: Vector3[] = [];
  const surface = (d: Vector3, lift: number) =>
    d
      .clone()
      .multiplyScalar(
        (opts.drawn ? opts.drawn([d.x, d.y, d.z]) : hullSurface(d, opts.hullSegments)) + lift + extra,
      );
  const upAt = (d: Vector3) =>
    opts.surface && !opts.surface.round ? new Vector3(...opts.surface.up([d.x, d.y, d.z])) : d;
  const tint = (hex: string) => new Color(toHex(mix(parseHex(hex), parseHex(recipe.palette.main), 0.12)));

  /** One ribbon along `line` (unit vectors), `half` wide on each side, `lift` above the hull. */
  const ribbon = (sink: Sink, line: Vector3[], half: number, lift: number, color: Color, bed = half) => {
    let along = 0;
    let prevL = -1;
    let prevR = -1;
    for (let i = 0; i < line.length; i++) {
      const p = line[i]!;
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const t = new Vector3().subVectors(b, a);
      if (t.lengthSq() < 1e-16) continue;
      const side = new Vector3()
        .crossVectors(t, p)
        .normalize()
        .multiplyScalar(half / R);
      if (i > 0) along += line[i - 1]!.distanceTo(p) * R;
      const dl = p.clone().add(side).normalize();
      const dr = p.clone().sub(side).normalize();
      if (opts.drawn) {
        // On real land a road is level from side to side and lies on the highest ground under it,
        // so neither its own edge nor a bump of the land shows through.
        const land = opts.drawn;
        let high = 0;
        for (const k of [-1, -0.5, 0, 0.5, 1]) {
          const d = p
            .clone()
            .addScaledVector(side, (k * bed) / half)
            .normalize();
          high = Math.max(high, land([d.x, d.y, d.z]));
        }
        const n = upAt(p);
        const l = sink.vertex(
          dl.clone().multiplyScalar(high + lift + extra),
          n,
          color,
          along / (half * 4),
          0,
        );
        const r = sink.vertex(
          dr.clone().multiplyScalar(high + lift + extra),
          n,
          color,
          along / (half * 4),
          1,
        );
        if (prevL >= 0) {
          sink.tri(prevL, l, r);
          sink.tri(prevL, r, prevR);
        }
        prevL = l;
        prevR = r;
        continue;
      }
      const l = sink.vertex(surface(dl, lift), dl, color, along / (half * 4), 0);
      const r = sink.vertex(surface(dr, lift), dr, color, along / (half * 4), 1);
      if (prevL >= 0) {
        // Counter-clockwise seen from outside (`l` is on the right of the direction of travel).
        sink.tri(prevL, l, r);
        sink.tri(prevL, r, prevR);
      }
      prevL = l;
      prevR = r;
    }
  };

  // 0.4: on real land a river is the sea's water (lava on a lava world) and its banks the land's.
  const wet = recipe.terrain ? landWater(recipe) : null;
  const riverColor = (own: string | null, usual: string) =>
    own ? new Color(own) : wet ? new Color(wet[0]).lerp(new Color(wet[1]), 0.45) : tint(usual);
  paths.forEach((path, k) => {
    const kind = PATH_COLORS[path.kind] ? path.kind : 'road';
    const colors = PATH_COLORS[kind]!;
    const line = densify(resolvePath(nodes, path), opts.drawn ? PATH_STEP / 2 : PATH_STEP).map(
      (v) => new Vector3(v[0], v[1], v[2]),
    );
    if (line.length < 2) return;
    const lift = (LIFT[kind] ?? 0.0025) + k * 0.00006;
    const isWater = WATER_KINDS.includes(path.kind);
    const half = path.width / 2;
    // Edge band under the path, then the path itself.
    ribbon(ground, line, half + (EDGE[kind] ?? 0.002), lift - 0.0007, tint(colors.edge), half);
    ribbon(
      isWater ? water : ground,
      line,
      half,
      lift,
      isWater ? riverColor(path.color, colors.main) : path.color ? new Color(path.color) : tint(colors.main),
    );

    // Ponds where a river ends in open ground.
    for (const end of pondEnds(nodes, paths, path, opts.surface)) {
      const c = new Vector3(end[0], end[1], end[2]);
      const pr = half * 1.9;
      const ring = 16;
      const basis = new Matrix4().lookAt(
        new Vector3(),
        c,
        Math.abs(c.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0),
      );
      const ex = new Vector3().setFromMatrixColumn(basis, 0);
      const ey = new Vector3().setFromMatrixColumn(basis, 1);
      const at = (rad: number, ang: number) =>
        c
          .clone()
          .add(ex.clone().multiplyScalar((Math.cos(ang) * rad) / R))
          .add(ey.clone().multiplyScalar((Math.sin(ang) * rad) / R))
          .normalize();
      const wc = riverColor(path.color, colors.main);
      const bc = tint(colors.edge);
      const centre = water.vertex(surface(c, lift), c, wc, 0.5, 0.5);
      const rim: number[] = [];
      const bankIn: number[] = [];
      const bankOut: number[] = [];
      for (let i = 0; i < ring; i++) {
        const ang = (i / ring) * Math.PI * 2;
        const d = at(pr, ang);
        rim.push(water.vertex(surface(d, lift), d, wc, 0.5 + Math.cos(ang) / 2, 0.5 + Math.sin(ang) / 2));
        const d2 = at(pr * 0.96, ang);
        const d3 = at(pr + (EDGE[kind] ?? 0.002) * 1.4, ang);
        bankIn.push(ground.vertex(surface(d2, lift - 0.0007), d2, bc, 0, 0));
        bankOut.push(ground.vertex(surface(d3, lift - 0.0007), d3, bc, 0, 0));
      }
      for (let i = 0; i < ring; i++) {
        const j = (i + 1) % ring;
        water.tri(centre, rim[j]!, rim[i]!);
        ground.tri(bankIn[i]!, bankIn[j]!, bankOut[i]!);
        ground.tri(bankIn[j]!, bankOut[j]!, bankOut[i]!);
      }
    }

    // Lamps along roads, on alternating sides.
    if (kind === 'road') {
      let next = LAMP_EVERY * 0.5;
      let walked = 0;
      let side = 1;
      for (let i = 1; i < line.length && lamps.length < MAX_LAMPS; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const piece = a.angleTo(b);
        while (walked + piece >= next && lamps.length < MAX_LAMPS) {
          const p = a
            .clone()
            .lerp(b, piece > 0 ? (next - walked) / piece : 0)
            .normalize();
          const t = new Vector3().subVectors(b, a).normalize();
          const off = new Vector3()
            .crossVectors(t, p)
            .normalize()
            .multiplyScalar(((half + 0.006) / R) * side);
          const d = p.clone().add(off).normalize();
          const foot = surface(d, 0);
          const post = new BoxGeometry(0.0022, 0.024, 0.0022).translate(0, 0.012, 0);
          const tx = t
            .clone()
            .sub(d.clone().multiplyScalar(t.dot(d)))
            .normalize();
          const m = new Matrix4().makeBasis(tx, d, new Vector3().crossVectors(tx, d)).setPosition(foot);
          ground.geometry(post, m, new Color('#3c3934'));
          post.dispose();
          lamps.push(foot.clone().add(d.clone().multiplyScalar(0.026)));
          side = -side;
          next += LAMP_EVERY;
        }
        walked += piece;
      }
    }
  });

  // Bridges where a road or trail crosses a river: a flat deck with two short ramps and rails.
  for (const x of pathCrossings(nodes, paths)) {
    const up = new Vector3(x.at[0], x.at[1], x.at[2]);
    const along = new Vector3(x.along[0], x.along[1], x.along[2]);
    const side = new Vector3().crossVectors(up, along).normalize();
    const base = surface(up, 0);
    const span = x.riverWidth + 2 * (EDGE.river ?? 0.003) + 0.006;
    const width = x.roadWidth + 0.004;
    const top = 0.0068;
    const frame = (offsetAlong: number, offsetSide: number, height: number, tilt: number) => {
      const m = new Matrix4().makeBasis(along, up, side);
      const r = new Matrix4().makeRotationZ(tilt);
      m.multiply(r);
      const p = base
        .clone()
        .add(along.clone().multiplyScalar(offsetAlong))
        .add(side.clone().multiplyScalar(offsetSide))
        .add(up.clone().multiplyScalar(height));
      m.setPosition(p);
      return m;
    };
    const wood = new Color('#8a6242');
    const dark = new Color('#5f4129');
    const deck = new BoxGeometry(span, 0.0024, width);
    ground.geometry(deck, frame(0, 0, top + extra, 0), wood);
    const rampLen = 0.012;
    const rise = Math.atan2(top, rampLen);
    const ramp = new BoxGeometry(Math.hypot(rampLen, top), 0.0024, width);
    for (const s of [1, -1])
      ground.geometry(ramp, frame(s * (span / 2 + rampLen / 2 - 0.001), 0, top / 2 + extra, -s * rise), wood);
    const rail = new BoxGeometry(span, 0.0035, 0.0012);
    for (const s of [1, -1])
      ground.geometry(rail, frame(0, s * (width / 2 - 0.0006), top + 0.003 + extra, 0), dark);
    deck.dispose();
    ramp.dispose();
    rail.dispose();
  }

  const group = new Group();
  group.name = 'paths';
  const own: { geo: BufferGeometry; mat: MeshStandardMaterial }[] = [];
  let tex: DataTexture | null = null;
  const gGeo = ground.build();
  if (gGeo) {
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    const mesh = new Mesh(gGeo, mat);
    mesh.name = 'paths:ground';
    group.add(mesh);
    own.push({ geo: gGeo, mat });
  }
  const wGeo = water.build();
  const hot = recipe.terrain !== undefined && recipe.mix.climate === 'lava';
  if (wGeo) {
    tex = waterTexture();
    const mat = new MeshStandardMaterial({
      vertexColors: true,
      map: tex,
      roughness: 0.28,
      metalness: 0.05,
      emissive: new Color(hot ? '#ff5a1c' : '#1d4f73'),
      emissiveIntensity: hot ? 0.7 : 0.18,
    });
    const mesh = new Mesh(wGeo, mat);
    mesh.name = 'paths:water';
    group.add(mesh);
    own.push({ geo: wGeo, mat });
  }
  return {
    object: group,
    triangles: ground.triangles + water.triangles,
    lamps,
    flowing: tex !== null,
    update(dt) {
      if (!tex) return;
      tex.offset.x = (tex.offset.x - dt * 0.35) % 1;
    },
    dispose() {
      for (const o of own) {
        o.geo.dispose();
        o.mat.dispose();
      }
      tex?.dispose();
    },
  };
}
