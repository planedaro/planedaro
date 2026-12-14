/**
 * buildPlanet({ signal }): a page that removes a planet while it builds does no more work for
 * it. The build checks the signal after each painting step; once aborted it frees every
 * material it made and rejects with the signal's reason. (In CI #56 the page froze for eight
 * seconds right after its planets were removed; a build still running is one such leftover.)
 */
import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import type { PlanetRecipe } from '../src/core/index';
import { MATERIAL_ROLES, examplePlanet, mixPlanet } from '../src/mixer/index';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import golden from '../../../fixtures/golden-planets.json';

const recipes = golden.planets as unknown as PlanetRecipe[];
const base = examplePlanet();
// A planet with a cat: its build paints again after the first step (the cat's coat).
const withCat = mixPlanet({ seed: 3, mix: { ...base.mix, dweller: 'cat' }, palette: base.palette }).recipe;

/** A material source that counts what it made and what was freed. */
function counting(onCall?: (n: number) => void) {
  const made: MeshStandardMaterial[] = [];
  let freed = 0;
  const source: MaterialSource = async () => {
    const m = new MeshStandardMaterial();
    m.addEventListener('dispose', () => freed++);
    made.push(m);
    onCall?.(made.length);
    return m;
  };
  return { source, made, freed: () => freed };
}

describe('buildPlanet abort', () => {
  it('the cat planet really paints after the first step', async () => {
    const c = counting();
    (await buildPlanet(withCat, { materials: c.source })).dispose();
    expect(c.made.length).toBeGreaterThan(1 + MATERIAL_ROLES.length);
  });

  it('stops after the first painting step, frees what it made, rejects with the reason', async () => {
    const abort = new AbortController();
    const reason = new Error('removed from the page');
    const c = counting((n) => n === 1 && abort.abort(reason));
    await expect(buildPlanet(recipes[0]!, { materials: c.source, signal: abort.signal })).rejects.toBe(
      reason,
    );
    // Only the first step ran: the hull and one material per role, no looks or coats after it.
    expect(c.made.length).toBe(1 + MATERIAL_ROLES.length);
    expect(c.freed()).toBe(c.made.length);
  });

  it('an already aborted signal builds nothing past the first step', async () => {
    const abort = new AbortController();
    abort.abort();
    const c = counting();
    await expect(buildPlanet(recipes[1]!, { materials: c.source, signal: abort.signal })).rejects.toThrow();
    expect(c.freed()).toBe(c.made.length);
  });

  it('a signal that is never aborted changes nothing', async () => {
    const plain = counting();
    const watched = counting();
    const a = await buildPlanet(recipes[2]!, { materials: plain.source });
    const b = await buildPlanet(recipes[2]!, {
      materials: watched.source,
      signal: new AbortController().signal,
    });
    expect(b.stats.triangles).toBe(a.stats.triangles);
    expect(b.stats.built).toBe(a.stats.built);
    expect(watched.made.length).toBe(plain.made.length);
    a.dispose();
    b.dispose();
  });
});
