/**
 * Pipe line between two buildings (the ends come from `ctx.ends`, worked out from the
 * buildings it links, so it follows them), built in planet space: it rises from the ground at one
 * end, runs along the surface on brass-clamped supports, and drops at the other end. A hand
 * wheel valve and a pressure gauge are optional.
 */
import { BufferAttribute, Group, Mesh, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { tube } from '../shapes/index';
import { placeOnSurface } from '../craft/place';
import { box, circle, cyl, mark, type FamilyBuilder } from './parts';

/** Recipe coordinates of a unit vector. */
function lonLat(v: Vector3): [number, number] {
  let lon = Math.atan2(v.x, v.z) / (Math.PI * 2);
  if (lon < 0) lon += 1;
  return [lon, Math.asin(Math.max(-1, Math.min(1, v.y))) / Math.PI + 0.5];
}

/** Builds one pipe from its checked params and colours (a family builder). */
export const buildPipe: FamilyBuilder = (p, c) => {
  const g = new Group();
  const R = c.radius;
  if (!c.ends) return g;
  const a = c.ends[0].clone().normalize();
  const b = c.ends[1].clone().normalize();
  const radius = p.radius as number;
  const lift = p.lift as number;
  const { metal, trim, stone } = c.mats;
  const span = a.angleTo(b);
  const at = (t: number) => {
    // Great-circle point at fraction t.
    if (span < 1e-6) return a.clone();
    const s = Math.sin(span);
    return a
      .clone()
      .multiplyScalar(Math.sin((1 - t) * span) / s)
      .addScaledVector(b, Math.sin(t * span) / s)
      .normalize();
  };

  const pts: number[] = [];
  const push = (v: Vector3, h: number) => pts.push(v.x * (R + h), v.y * (R + h), v.z * (R + h));
  push(a, -0.004);
  push(a, lift * 0.55);
  const steps = Math.max(4, Math.round((span * R) / 0.02));
  for (let i = 0; i <= steps; i++) {
    const t = 0.06 + (0.88 * i) / steps;
    push(at(t), lift);
  }
  push(b, lift * 0.55);
  push(b, -0.004);
  const geo = tube(pts, { radius, radialSegments: 10, tension: 0.35 });
  // Plates along the pipe at a steady size: stretch u by the length.
  const uv = geo.getAttribute('uv') as BufferAttribute;
  const len = span * R + lift * 2;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 0.12);
  g.add(new Mesh(geo, metal));

  const stand = (o: Group | Mesh, v: Vector3, h = 0, rot = 0) => {
    const [lon, lat] = lonLat(v);
    placeOnSurface(o, lon, lat, R, rot, h);
    g.add(o);
    return o;
  };
  // Flanges where the pipe meets the ground, with rivets.
  for (const v of [a, b]) {
    const f = new Group();
    f.add(cyl(stone, { radiusTop: radius * 2.4, height: 0.006, radial: 14, bevel: 0.0015 }, 0, 0.002, 0));
    f.add(cyl(trim, { radiusTop: radius * 1.7, height: 0.006, radial: 14, bevel: 0.0015 }, 0, 0.012, 0));
    mark(f, 'rivet', circle(radius * 1.75, 0.012, 6));
    stand(f, v);
  }
  // Supports with clamps.
  const supports = Math.max(0, Math.floor((span * R) / 0.07));
  for (let i = 1; i <= supports; i++) {
    const v = at(i / (supports + 1));
    const s = new Group();
    s.add(cyl(stone, { radiusTop: 0.006, height: 0.005, radial: 8, bevel: 0.001 }, 0, 0.0015, 0));
    s.add(cyl(trim, { radiusTop: 0.0022, height: lift, radial: 6, bevel: 0.0008 }, 0, lift / 2 - 0.002, 0));
    s.add(box(trim, radius * 2.6, 0.004, 0.006, 0, lift - radius - 0.002, 0, 0.001));
    stand(s, v, 0, 0);
  }
  if (p.valve) {
    const v = at(0.5);
    const w = new Group();
    w.add(cyl(trim, { radiusTop: 0.0025, height: 0.016, radial: 8 }, 0, lift + radius + 0.006, 0));
    const wheel = new Mesh(new TorusGeometry(radius * 1.8, 0.0022, 6, 20), c.mats.wall);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = lift + radius + 0.014;
    w.add(wheel);
    for (const turn of [0, Math.PI / 2]) {
      const spoke = box(c.mats.wall, radius * 3.4, 0.0018, 0.0018, 0, lift + radius + 0.014, 0, 0.0005);
      spoke.rotation.y = turn;
      w.add(spoke);
    }
    stand(w, v);
  }
  if (p.gauge) {
    const v = at(0.3);
    const gg = new Group();
    gg.add(cyl(trim, { radiusTop: 0.002, height: 0.014, radial: 6 }, 0, lift + radius + 0.006, 0));
    const dial = cyl(
      c.face,
      { radiusTop: 0.009, height: 0.004, radial: 20, bevel: 0.001 },
      0,
      lift + radius + 0.02,
      0,
    );
    dial.rotation.x = Math.PI / 2;
    gg.add(dial);
    const rim = new Mesh(new TorusGeometry(0.009, 0.0016, 6, 20), trim);
    rim.position.set(0, lift + radius + 0.02, 0.002);
    gg.add(rim);
    const needle = new Mesh(new SphereGeometry(0.0015, 6, 4), c.ink);
    needle.position.set(0.003, lift + radius + 0.022, 0.0025);
    gg.add(needle);
    stand(gg, v, 0, c.rng.next());
  }
  return g;
};
