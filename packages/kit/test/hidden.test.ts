import { describe, expect, it } from 'vitest';
import { DoubleSide, MeshStandardMaterial, Raycaster, Vector3, type Material, type Mesh } from 'three';
import { makeRng, type PlanetRecipe } from '../src/core/index';
import {
  MATERIAL_ROLES,
  examplePlanet,
  familySpec,
  mixPlanet,
  readParams,
  rollCards,
  styleSpec,
} from '../src/mixer/index';
import { familyBuilder } from '../src/planet/index';

// Triangles nobody can see (inside another part, or face down on the ground) still cost the
// GPU. K3 measured 30 % of the object triangles hidden and cut it to about 14 %; this keeps it
// from growing back. A triangle counts as hidden when the point just off its face is inside
// another part: rays in three directions all cross that part's surface an odd number of times.
const DIRS = [new Vector3(1, 0.13, 0.07), new Vector3(-0.2, 0.11, 1), new Vector3(0.05, 1, -0.17)].map((d) =>
  d.normalize(),
);

function hiddenShare(recipe: PlanetRecipe): { total: number; hidden: number } {
  const m = new MeshStandardMaterial({ side: DoubleSide }); // rays must hit faces from inside too
  const rc = new Raycaster();
  let total = 0;
  let hidden = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const n = new Vector3();
  for (const node of recipe.nodes) {
    const spec = familySpec(node.family!)!;
    if (spec.span) continue;
    const o = familyBuilder(node.family!)!(readParams(spec, node.params), {
      mats: Object.fromEntries(MATERIAL_ROLES.map((k) => [k, m])) as unknown as Record<
        (typeof MATERIAL_ROLES)[number],
        Material
      >,
      glass: m,
      darkGlass: m,
      face: m,
      ink: m,
      style: styleSpec(recipe.mix.style),
      rng: makeRng(1),
      radius: 0.95,
      node,
    });
    o.updateMatrixWorld(true);
    const meshes: Mesh[] = [];
    o.traverse((x) => {
      if ((x as Mesh).isMesh) meshes.push(x as Mesh);
    });
    for (const mesh of meshes) {
      const others = meshes.filter((x) => x !== mesh);
      const pos = mesh.geometry.getAttribute('position');
      const idx = mesh.geometry.index;
      const count = idx ? idx.count : pos.count;
      for (let i = 0; i < count; i += 3) {
        total++;
        a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
        n.subVectors(b, a).cross(c.clone().sub(a));
        if (n.lengthSq() < 1e-20) continue;
        n.normalize();
        const centre = a.clone().add(b).add(c).divideScalar(3);
        if (n.y < -0.9 && centre.y < 0.004) {
          hidden++;
          continue;
        }
        if (!others.length) continue;
        const q = centre.addScaledVector(n, 0.0005);
        let inside = true;
        for (const d of DIRS) {
          rc.set(q, d);
          if (rc.intersectObjects(others, false).length % 2 === 0) {
            inside = false;
            break;
          }
        }
        if (inside) hidden++;
      }
    }
  }
  return { total, hidden };
}

describe('hidden triangles', () => {
  it('stay under 15 % on the sample planet and on random ones', () => {
    const sample = examplePlanet();
    const recipes = [sample];
    let cards = { mix: sample.mix, palette: sample.palette };
    for (let i = 0; i < 3; i++) {
      cards = rollCards(cards, new Set(), 900 + i);
      recipes.push(mixPlanet({ seed: 4000 + i, ...cards }).recipe);
    }
    for (const r of recipes) {
      const { total, hidden } = hiddenShare(r);
      expect(hidden / total, `seed ${r.seed}: ${hidden} of ${total}`).toBeLessThan(0.15);
    }
  }, 60_000);
});
