import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import { CLIMATES, validatePlanet, type PlanetRecipe } from '../src/core/index';
import {
  HULL_COST,
  availableStyles,
  availableTopics,
  examplePlanet,
  familySpec,
  mixPlanet,
  readParams,
} from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import golden from '../../../fixtures/golden-planets.json';
import { drawables, triangles } from './scene-stats';

// Plan, section 10: one planet up close ≤ 150k triangles and ≤ 120 draw calls. Here the main pass
// is counted in Node (shadows draw shadow casters once more, so the main pass must stay at or
// under half of 120); the lab e2e test reads the renderer's real count with shadows.
const MAX_TRIANGLES = 150_000;
const MAX_MAIN_PASS = 60;

/** Plain materials: painting is tested on its own, the budget is about geometry. */
const plain: MaterialSource = async () => new MeshStandardMaterial();
const planets = golden.planets as unknown as PlanetRecipe[];

describe('golden planets', () => {
  it('are 20 valid recipes, the first one the sample planet', () => {
    expect(planets).toHaveLength(20);
    for (const r of planets) expect(validatePlanet(r).warnings, r.name).toEqual([]);
    expect(planets[0]).toEqual(examplePlanet());
  });

  it('cover every climate and every mood', () => {
    expect(new Set(planets.map((r) => r.mix.climate)).size).toBe(CLIMATES.length);
    expect(new Set(planets.map((r) => r.mix.mood)).size).toBe(6);
  });

  it('build inside the budget, with every object built', async () => {
    const sizes: string[] = [];
    for (const r of planets) {
      const p = await buildPlanet(r, { materials: plain });
      const tri = triangles(p.object);
      const calls = drawables(p.object);
      expect(tri, r.name).toBeLessThanOrEqual(MAX_TRIANGLES);
      expect(calls, r.name).toBeLessThanOrEqual(MAX_MAIN_PASS);
      expect(p.stats.built, r.name).toBe(r.nodes.length);
      expect(p.stats.overBudget, r.name).toBe(0);
      sizes.push(`${r.name}: ${tri} tris, ${calls} draws`);
      p.dispose();
    }
    // Recorded so a change in size shows up in review (update on purpose, never to get green).
    expect(sizes).toMatchSnapshot();
  }, 120_000);
});

describe('budget sweep over every topic × style × climate', () => {
  // Grows by itself: K6b added styles, K6d topics; every combination must keep the budget.
  // K6d (Zehra's OK, card): with 16 topics, three real builds per combination (3,072) took about
  // seven minutes. Now every combination is built once for real (1,024 builds, one test per
  // topic) and all three seeds of every combination are checked on the recipe: the triangle
  // bounds the mixer adds up (each family's `cost`, tested against real objects elsewhere).
  const base = examplePlanet();
  const seedOf = (seed: number, combos: number) => seed * 7919 + combos;

  it('keeps every combination and seed inside the triangle budget on paper', () => {
    let combos = 0;
    for (const topic of availableTopics())
      for (const style of availableStyles())
        for (const climate of CLIMATES)
          for (const seed of [11, 22, 33]) {
            const r = mixPlanet({
              seed: seedOf(seed, combos),
              mix: { ...base.mix, topic, style, climate },
              palette: base.palette,
            }).recipe;
            let tris = HULL_COST;
            for (const n of r.nodes) {
              const spec = familySpec(n.family!)!;
              tris += spec.cost(readParams(spec, n.params));
            }
            expect(tris, `${topic}/${style}/${climate}/${r.seed}`).toBeLessThanOrEqual(MAX_TRIANGLES);
            combos++;
          }
    expect(combos).toBe(availableTopics().length * availableStyles().length * CLIMATES.length * 3);
  }, 120_000);

  for (const topic of availableTopics())
    it(`builds every style × climate of "${topic}" inside the budget`, async () => {
      let combos = 0;
      for (const style of availableStyles())
        for (const climate of CLIMATES) {
          const r = mixPlanet({
            seed: seedOf(11, combos),
            mix: { ...base.mix, topic, style, climate },
            palette: base.palette,
          }).recipe;
          const p = await buildPlanet(r, { materials: plain });
          const label = `${topic}/${style}/${climate}/${r.seed}`;
          expect(triangles(p.object), label).toBeLessThanOrEqual(MAX_TRIANGLES);
          expect(drawables(p.object), label).toBeLessThanOrEqual(MAX_MAIN_PASS);
          expect(p.stats.built, label).toBe(r.nodes.length);
          p.dispose();
          combos++;
        }
      expect(combos).toBe(availableStyles().length * CLIMATES.length);
    }, 120_000);
});
