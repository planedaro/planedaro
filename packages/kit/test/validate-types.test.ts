import { describe, expect, it } from 'vitest';
import { validatePlanet } from '../src/core/index';
import { examplePlanet } from '../src/mixer/index';

// K6: the validator still never throws and still replaces bad values with safe ones, but a field
// of the wrong type now gives a warning instead of being replaced silently.
describe('validator: wrong-typed fields are reported', () => {
  it('stays silent for a good recipe and for nulls where null is allowed', () => {
    expect(validatePlanet(examplePlanet()).warnings).toEqual([]);
    const r = validatePlanet({
      ...examplePlanet(),
      born: null,
      from: null,
      atmosphere: { glow: 0.2, tint: null },
    });
    expect(r.warnings).toEqual([]);
  });

  it('names every wrong-typed field and still returns safe values', () => {
    const bad = {
      ...examplePlanet(),
      name: 5,
      by: ['x'],
      born: 'yesterday',
      from: 'PL 1',
      mix: 'clockwork',
      palette: { main: 'red', accent: 12 },
      body: { material: 'rock', size: 'mid', wear: '0.5' },
      atmosphere: { glow: true, clouds: Number.NaN, tint: 'blue' },
      rings: {},
      moons: 'none',
      nodes: 3,
      show: {},
      sketches: [],
      extra: 'x',
    };
    const { recipe, warnings } = validatePlanet(bad);
    const said = (part: string) => warnings.some((w) => w.startsWith(part));
    for (const f of ['name', 'by', 'mix ', 'rings', 'moons', 'nodes', 'show', 'sketches', 'extra'])
      expect(said(f), f).toBe(true);
    for (const f of ['born', 'from', 'palette.main', 'palette.accent', 'body.wear', 'atmosphere.glow'])
      expect(said(f), f).toBe(true);
    expect(said('atmosphere.clouds'), 'NaN is not a number').toBe(true);
    expect(said('atmosphere.tint')).toBe(true);
    expect(recipe.name).toBe('');
    expect(recipe.born).toBeNull();
    expect(recipe.palette.main).toMatch(/^#[0-9a-f]{6}$/);
    expect(recipe.nodes).toEqual([]);
    // Validating the result again changes nothing and warns about nothing.
    const again = validatePlanet(recipe);
    expect(again.recipe).toEqual(recipe);
    expect(again.warnings).toEqual([]);
  });

  it('does not warn about numbers that are only out of range (they are clamped)', () => {
    const r = validatePlanet({ ...examplePlanet(), body: { material: 'rock', size: 'mid', wear: 7 } });
    expect(r.recipe.body.wear).toBe(1);
    expect(r.warnings).toEqual([]);
  });
});
