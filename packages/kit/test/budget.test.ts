import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import { CLIMATES, validatePlanet, type PlanetRecipe } from '../src/core/index';
import { availableStyles, availableTopics, examplePlanet, mixPlanet } from '../src/mixer/index';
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
  // Grows by itself: K6b adds styles, K6d topics; every combination must keep the budget.
  it('keeps every combination inside the budget', async () => {
    const base = examplePlanet();
    let combos = 0;
    for (const topic of availableTopics())
      for (const style of availableStyles())
        for (const climate of CLIMATES)
          for (const seed of [11, 22, 33]) {
            const r = mixPlanet({
              seed: seed * 7919 + combos,
              mix: { ...base.mix, topic, style, climate },
              palette: base.palette,
            }).recipe;
            const p = await buildPlanet(r, { materials: plain });
            const label = `${topic}/${style}/${climate}/${r.seed}`;
            expect(triangles(p.object), label).toBeLessThanOrEqual(MAX_TRIANGLES);
            expect(drawables(p.object), label).toBeLessThanOrEqual(MAX_MAIN_PASS);
            p.dispose();
            combos++;
          }
    expect(combos).toBe(availableTopics().length * availableStyles().length * CLIMATES.length * 3);
  }, 120_000);
});
