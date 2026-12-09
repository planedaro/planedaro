import { describe, expect, it } from 'vitest';
import {
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Sphere,
  Vector2,
  Vector3,
  type BatchedMesh,
  type Mesh,
  type Object3D,
} from 'three';
import { HULL_RADIUS, examplePlanet } from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';

const plain: MaterialSource = async () => new MeshStandardMaterial();

/** Rays from a camera on +z, spread over the whole disc of the planet and a little past it. */
function* rays(count: number): Generator<Raycaster> {
  const cam = new PerspectiveCamera(40, 1, 0.1, 100);
  cam.position.set(0, 0, 3.2);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const r = new Raycaster();
  for (let k = 0; k < count; k++) {
    r.setFromCamera(new Vector2(Math.sin(k * 1.7) * 0.7, Math.cos(k * 2.3) * 0.7), cam);
    yield r;
  }
}

/** The plain way: every triangle of every drawn object, cut off where the ray enters the hull. */
function fullScan(root: Object3D, ray: Raycaster, ids: string[], hidden: Set<number>) {
  const all: Object3D[] = [];
  let hull: Mesh | null = null;
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.name === 'hull') hull = m;
    else if (m.isMesh && (m.geometry.getAttribute('tag') || (m as unknown as BatchedMesh).isBatchedMesh))
      all.push(m);
  });
  const h = hull as Mesh | null;
  const s = new Sphere(new Vector3(), h!.geometry.boundingSphere!.radius).applyMatrix4(h!.matrixWorld);
  const entry = ray.ray.intersectSphere(s, new Vector3())?.distanceTo(ray.ray.origin) ?? Infinity;
  for (const hit of ray.intersectObjects(all, false)) {
    if (hit.distance > entry) return null;
    if ((hit.object as unknown as BatchedMesh).isBatchedMesh) return { id: '(moving)', point: hit.point };
    const i = ((hit.object as Mesh).geometry.getAttribute('tag').getX(hit.face!.a) ?? -1) | 0;
    if (i >= 0 && !hidden.has(i) && ids[i]) return { id: ids[i], point: hit.point };
  }
  return null;
}

describe('planet: picking', () => {
  it('finds the same object as a full triangle scan, also with objects hidden', async () => {
    const r = examplePlanet();
    const ids = r.nodes.map((n) => n.id);
    const p = await buildPlanet(r, { materials: plain });
    p.object.updateMatrixWorld(true);
    // Hide every fifth object: their triangles fold away and a pick must look past them.
    // Only lone objects (no slot children, no pipe to them), so the hidden set is exactly these.
    const linked = new Set(r.nodes.flatMap((n) => n.link ?? []));
    const off = r.nodes
      .filter((n, i) => i % 5 === 2 && n.at && !n.link && !linked.has(n.id))
      .filter((n) => Object.values(n.slots).every((c) => !c.length))
      .map((n) => n.id);
    expect(off.length).toBeGreaterThan(2);
    const sets: [string[], Set<number>][] = [
      [[], new Set()],
      [off, new Set(off.map((id) => ids.indexOf(id)))],
    ];
    let hits = 0;
    for (const [hide, hidden] of sets) {
      p.hide(hide);
      for (const ray of rays(500)) {
        const want = fullScan(p.object, ray, ids, hidden);
        const got = p.pick(ray);
        if (!want) {
          expect(got).toBeNull();
          continue;
        }
        hits++;
        expect(got).not.toBeNull();
        if (want.id !== '(moving)') expect(got!.id).toBe(want.id);
        expect(got!.point.distanceTo(want.point)).toBeLessThan(1e-6);
      }
    }
    expect(hits).toBeGreaterThan(100);
    p.dispose();
  });

  it('cannot pick an object on the far side through the planet', async () => {
    const r = examplePlanet();
    const p = await buildPlanet(r, { materials: plain });
    p.object.updateMatrixWorld(true);
    // A point is in sight when the line from the eye to it does not pass through the planet.
    const eye = new Vector3(0, 0, 3.2);
    const core = new Sphere(new Vector3(), HULL_RADIUS * 0.99);
    let hits = 0;
    for (const ray of rays(2000)) {
      const got = p.pick(ray);
      if (!got) continue;
      hits++;
      const enter = ray.ray.intersectSphere(core, new Vector3());
      const blocked = enter !== null && enter.distanceTo(eye) < got.point.distanceTo(eye);
      expect(
        blocked,
        `${got.id} at ${got.point
          .toArray()
          .map((x) => x.toFixed(3))
          .join(' ')}`,
      ).toBe(false);
    }
    expect(hits).toBeGreaterThan(200);
    p.dispose();
  });
});
