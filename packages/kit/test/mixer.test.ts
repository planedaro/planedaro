import { describe, expect, it } from 'vitest';
import {
  ACTIONS,
  DWELLERS,
  SECRETS,
  TOPICS,
  hash32,
  validatePlanet,
  type PlanetRecipe,
} from '../src/core/index';
import {
  CARDS,
  EXAMPLE_SEED,
  HULL_RADIUS,
  PALETTES,
  angle,
  towards,
  availableFamilies,
  cardChoices,
  connectorEnds,
  examplePlanet,
  familySpec,
  mixPlanet,
  readParams,
  rollCards,
  toLonLat,
  toVec,
  type CardName,
  type Cards,
} from '../src/mixer/index';

const base = examplePlanet();
const cards: Cards = { mix: base.mix, palette: base.palette };
const mixed = (seed: number, c: Cards = cards) => mixPlanet({ seed, ...c }).recipe;

/** A short, stable summary for the snapshot: what was built, and a hash of everything. */
function summary(r: PlanetRecipe) {
  const families: Record<string, number> = {};
  for (const n of r.nodes) families[n.family!] = (families[n.family!] ?? 0) + 1;
  return { families, body: r.body.material, hash: hash32(JSON.stringify(r)) };
}

describe('mixer: same cards, same planet', () => {
  it('is deterministic', () => {
    expect(mixed(42)).toEqual(mixed(42));
    expect(mixed(42)).not.toEqual(mixed(43));
  });
  it('keeps the sample planet stable (a change here changes every shared link)', () => {
    expect(base.seed).toBe(EXAMPLE_SEED);
    expect(base.name).toBe('Buhar Dairesi');
    expect(summary(base)).toMatchSnapshot();
  });
});

describe('mixer: output is a valid recipe', () => {
  it('passes the validator unchanged, for 2,000 random card sets', () => {
    let c = cards;
    for (let i = 0; i < 2000; i++) {
      c = rollCards(c, new Set(), i * 2654435761);
      const r = mixed((i * 40503) >>> 0, c);
      const v = validatePlanet(r);
      expect(v.warnings, `seed ${r.seed}`).toEqual([]);
      expect(v.recipe).toEqual(r);
    }
  }, 60_000);
});

describe('mixer: placement', () => {
  it('stands every object on free ground, outside the polar caps', () => {
    for (let s = 0; s < 150; s++) {
      const r = mixed(s * 7919 + 1);
      const solid = r.nodes.filter((n) => n.family !== 'pipe');
      const spots = solid.map((n) => {
        const spec = familySpec(n.family!)!;
        return { v: toVec(n.at![0], n.at![1]), r: spec.footprint(readParams(spec, n.params)) * n.scale, n };
      });
      for (const a of spots) {
        expect(a.n.at![1]).toBeGreaterThanOrEqual(0.1);
        expect(a.n.at![1]).toBeLessThanOrEqual(0.93);
      }
      for (let i = 0; i < spots.length; i++)
        for (let j = i + 1; j < spots.length; j++) {
          const a = spots[i]!;
          const b = spots[j]!;
          expect(angle(a.v, b.v) * HULL_RADIUS, `${a.n.id}/${b.n.id} seed ${r.seed}`).toBeGreaterThan(
            a.r + b.r,
          );
        }
    }
  });

  it('puts the hero at the front centre, facing the viewer', () => {
    const hero = base.nodes[0]!;
    expect(hero.family).toBe('clock');
    expect(hero.params.kind).toBe('tower');
    expect(hero.rot).toBe(0);
    const [lon, lat] = toLonLat(toVec(hero.at![0], hero.at![1]));
    expect(Math.min(lon, 1 - lon)).toBeLessThan(0.001);
    expect(lat).toBeCloseTo(0.78, 3);
  });

  it('runs pipes between two buildings without crossing a third', () => {
    let pipes = 0;
    for (let s = 0; s < 80; s++) {
      const r = mixed(s * 104729 + 3);
      const solid = r.nodes.filter((n) => n.family !== 'pipe');
      for (const p of r.nodes.filter((n) => n.family === 'pipe')) {
        pipes++;
        // A pipe is tied to two buildings by id and has no position of its own.
        expect(p.at).toBeUndefined();
        expect(p.link).toHaveLength(2);
        const [ia, ib] = p.link!;
        expect(ia).not.toBe(ib);
        const owners = [ia, ib].map((id) => solid.find((n) => n.id === id)!);
        for (const o of owners) expect(['house', 'tower']).toContain(o.family);
        const ends = connectorEnds(r.nodes, p.link!)!;
        expect(ends, `pipe ${p.id}, seed ${r.seed}`).not.toBeNull();
        const { s: a, e: b } = ends;
        // Each end sits inside its building's footprint (where the pipe goes in).
        owners.forEach((o, i) => {
          const spec = familySpec(o.family!)!;
          expect(
            angle(i === 0 ? a : b, toVec(o.at![0], o.at![1])) * HULL_RADIUS,
            `pipe ${p.id} end ${i}, seed ${r.seed}`,
          ).toBeLessThanOrEqual(spec.footprint(readParams(spec, o.params)) * o.scale + 1e-9);
        });
        // ...and the path between them stays clear of every other object.
        const radius = p.params.radius as number;
        for (let k = 0; k <= 20; k++) {
          const pt = towards(a, b, (angle(a, b) * k) / 20);
          for (const n of solid) {
            if (owners.includes(n)) continue;
            const spec = familySpec(n.family!)!;
            const fp = spec.footprint(readParams(spec, n.params)) * n.scale;
            expect(
              angle(pt, toVec(n.at![0], n.at![1])) * HULL_RADIUS,
              `pipe ${p.id} crosses ${n.id}, seed ${r.seed}`,
            ).toBeGreaterThan(fp + radius);
          }
        }
      }
    }
    expect(pipes).toBeGreaterThan(80 * 2); // most planets get their pipes
  });

  it('only uses families that can be built', () => {
    for (let s = 0; s < 50; s++)
      for (const n of mixed(s).nodes) expect(availableFamilies()).toContain(n.family);
  });
});

describe('mixer: cards', () => {
  it('lists only built values as choices', () => {
    // K6d: all 16 catalogue topics, in catalogue order.
    expect(cardChoices('topic')).toEqual([...TOPICS]);
    expect(cardChoices('style')).toEqual([
      'steam-copper',
      'ink',
      'origami',
      'art-deco',
      'crystal',
      'stone-clay',
      'neon-night',
      'knit',
    ]);
    expect(cardChoices('mood')).toEqual([
      'calm-morning',
      'busy-noon',
      'golden-dusk',
      'night-lamp',
      'rainy',
      'festive',
    ]);
    // K7: the living cards roll too.
    expect(cardChoices('dweller')).toEqual(DWELLERS);
    expect(cardChoices('action')).toEqual(ACTIONS);
    expect(cardChoices('secret')).toEqual(SECRETS);
  });

  it('keeps locked cards and rolls the others (K7: the living cards roll too)', () => {
    const locks = new Set<CardName>(['climate', 'palette', 'dweller', 'secret']);
    let changed = 0;
    for (let s = 1; s < 60; s++) {
      const next = rollCards(cards, locks, s);
      expect(next.mix.climate).toBe(cards.mix.climate);
      expect(next.palette).toEqual(cards.palette);
      expect(next.mix.dweller).toBe(cards.mix.dweller);
      expect(next.mix.secret).toBe(cards.mix.secret);
      if (next.mix.mood !== cards.mix.mood || next.mix.tempo !== cards.mix.tempo) changed++;
    }
    expect(changed).toBeGreaterThan(40);
    // Unlocked, the living cards come up with different values.
    const seen = { dweller: new Set<string>(), action: new Set<string>(), secret: new Set<string>() };
    for (let s = 1; s < 200; s++) {
      const next = rollCards(cards, new Set(), s);
      seen.dweller.add(next.mix.dweller);
      seen.action.add(next.mix.action);
      seen.secret.add(next.mix.secret);
    }
    expect(seen.dweller.size).toBeGreaterThan(5);
    expect(seen.action.size).toBeGreaterThan(4);
    expect(seen.secret.size).toBeGreaterThan(5);
  });

  it('gives the other cards the same values whatever is locked', () => {
    const free = rollCards(cards, new Set(), 99);
    const oneLocked = rollCards(cards, new Set<CardName>(['mood']), 99);
    expect(oneLocked.mix.climate).toBe(free.mix.climate);
    expect(oneLocked.mix.tempo).toBe(free.mix.tempo);
    expect(oneLocked.palette).toEqual(free.palette);
    expect(oneLocked.mix.mood).toBe(cards.mix.mood);
    expect(CARDS).toHaveLength(9);
    expect(PALETTES.length).toBeGreaterThan(4);
  });

  it('falls back to a built topic and says so', () => {
    // Every catalogue topic is built since K6d, so the fallback is tested with an unknown id
    // (a recipe from a newer version or a site's own topic that is not registered here).
    const r = mixPlanet({ seed: 5, mix: { ...cards.mix, topic: 'moon-base' }, palette: cards.palette });
    expect(r.notes.join(' ')).toContain('topic "moon-base" is not built yet');
    expect(r.recipe.mix.topic).toBe('moon-base'); // the card keeps its value
    expect(r.recipe.nodes[0]!.family).toBe('clock');
  });
});
