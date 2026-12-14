/**
 * K7: living planets. Dwellers are placed only when the dweller card asks for them and never
 * change anything else; walkers' routes go round every obstacle; secrets open once; old recipes
 * build exactly as before.
 */
import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three';
import { DWELLERS, LIMITS, validatePlanet, type PlanetNode, type PlanetRecipe } from '../src/core/index';
import {
  HULL_RADIUS,
  angle,
  arcDistance,
  connectorEnds,
  examplePlanet,
  familySpec,
  findPath,
  mixPlanet,
  planDwellers,
  readParams,
  routeAt,
  routeObstacles,
  toVec,
  walkRoute,
  type Obstacle,
} from '../src/mixer/index';
import { misfitSlotChildren } from '../src/edit/rules';
import { buildPlanet, type MaterialSource } from '../src/planet/index';
import { secretKeeper } from '../src/planet/secrets';
import golden from '../../../fixtures/golden-planets.json';
import styles from '../../../fixtures/style-planets.json';
import topics from '../../../fixtures/topic-planets.json';

const plain: MaterialSource = async () => new MeshStandardMaterial();
const cam = new PerspectiveCamera();
const R = HULL_RADIUS;
const base = examplePlanet();
const CREATURES = ['cat', 'dog', 'fox', 'robot', 'snail', 'owl', 'bird', 'fish'];
const mixWith = (seed: number, mix: Partial<PlanetRecipe['mix']>) =>
  mixPlanet({ seed, mix: { ...base.mix, ...mix }, palette: base.palette }).recipe;
const isLiving = (n: PlanetNode) => n.family !== undefined && familySpec(n.family)?.creature !== undefined;

describe('K7 mixer: dwellers', () => {
  it('a planet with nobody living on it is exactly what it was before K7', () => {
    // The fixtures were mixed before K7 (dweller "nobody"): mixing their cards again gives the
    // same recipe, so the dweller dice never move anything else.
    const all = [...golden.planets, ...styles.planets, ...topics.planets] as unknown as PlanetRecipe[];
    let same = 0;
    for (const r of all) {
      expect(r.mix.dweller).toBe('nobody');
      const again = mixPlanet({
        seed: r.seed,
        mix: r.mix,
        palette: r.palette,
        name: r.name,
        by: r.by,
      }).recipe;
      expect(again.nodes, r.name).toEqual(r.nodes);
      same++;
    }
    expect(same).toBe(48);
  });

  it('places every dweller, in a fitting slot or on free ground, and the recipe stays valid', () => {
    for (const d of DWELLERS) {
      if (d === 'nobody') continue;
      let placed = 0;
      for (const topic of ['clockwork', 'books', 'garden', 'harbor']) {
        for (const climate of d === 'fish' ? ['ocean', 'stone'] : ['stone']) {
          const r = mixWith(31 + placed, { dweller: d, topic, climate });
          expect(validatePlanet(r).warnings, `${d} ${topic}`).toEqual([]);
          expect(misfitSlotChildren(r.nodes).size, `${d} ${topic}`).toBe(0);
          const fam = d === 'fish' && climate !== 'ocean' ? 'bowl' : d;
          const mine = r.nodes.filter((n) => n.family === fam);
          placed += mine.length;
          for (const n of mine) {
            if (!n.at) continue;
            // Never on a connector, never inside another object's footprint.
            const v = toVec(n.at[0], n.at[1]);
            const spec = familySpec(fam)!;
            const fr = spec.footprint(readParams(spec, n.params));
            for (const o of r.nodes) {
              if (o === n) continue;
              const os = o.family ? familySpec(o.family) : undefined;
              if (!os) continue;
              if (o.link) {
                const e = connectorEnds(r.nodes, o.link);
                if (e) expect(arcDistance(v, e.s, e.e) * R, `${d} on ${o.family}`).toBeGreaterThan(fr);
              } else if (o.at) {
                const or = os.footprint(readParams(os, o.params)) * o.scale;
                expect(angle(v, toVec(o.at[0], o.at[1])) * R, `${d} in ${o.family}`).toBeGreaterThan(fr + or);
              }
            }
          }
        }
      }
      expect(placed, d).toBeGreaterThan(0);
    }
  });

  it('no creature stands on a pipe, fence or bridge (600 planets with connectors)', () => {
    let creatures = 0;
    for (const d of ['dog', 'fox', 'robot', 'owl', 'cat'])
      for (const topic of ['clockwork', 'post', 'harbor', 'station', 'smithy'])
        for (let seed = 1; seed < 25; seed++) {
          const r = mixWith(seed, { dweller: d, topic });
          for (const n of r.nodes.filter((x) => x.family === d && x.at)) {
            creatures++;
            const v = toVec(n.at![0], n.at![1]);
            const fr = familySpec(d)!.footprint(readParams(familySpec(d)!, n.params));
            for (const o of r.nodes) {
              if (!o.link) continue;
              const e = connectorEnds(r.nodes, o.link);
              const cs = familySpec(o.family!)!;
              const w = cs.spanWidth ? cs.spanWidth(readParams(cs, o.params)) : 0.006;
              if (e)
                expect(arcDistance(v, e.s, e.e) * R, `${d} ${topic} ${seed}`).toBeGreaterThanOrEqual(
                  fr + w / 2,
                );
            }
          }
        }
    expect(creatures).toBeGreaterThan(500);
  });

  it('nobody means no creature and no reserved budget', () => {
    expect(planDwellers('nobody', 'stone', 5)).toEqual({ plan: [], cost: 0 });
    expect(planDwellers('cat', 'stone', 5).cost).toBeGreaterThan(0);
    const a = mixWith(5, { dweller: 'nobody' });
    expect(a.nodes.some(isLiving)).toBe(false);
    expect(a.nodes.some((n) => n.family === 'bowl')).toBe(false);
  });

  it('is deterministic', () => {
    for (const d of CREATURES) expect(mixWith(9, { dweller: d })).toEqual(mixWith(9, { dweller: d }));
  });

  it('the validator keeps at most LIMITS.creatures creatures', () => {
    const r = structuredClone(base);
    for (let i = 0; i < LIMITS.creatures + 3; i++)
      r.nodes.push({
        id: `c${i}`,
        family: 'snail',
        params: { size: 1 },
        at: [0.3 + i * 0.01, 0.5],
        rot: 0,
        scale: 1,
        colors: {},
        motion: [],
        slots: {},
      });
    const v = validatePlanet(r);
    expect(v.recipe.nodes.filter((n) => n.family === 'snail')).toHaveLength(LIMITS.creatures);
    expect(v.warnings.filter((w) => /creatures/.test(w))).toHaveLength(3);
  });
});

describe('K7 routes', () => {
  /** Every point of every walker's loop keeps clear of every obstacle it was given. */
  it('walkers never walk through anything, and their loops close', () => {
    let checked = 0;
    let moving = 0;
    for (const d of ['cat', 'dog', 'fox', 'robot', 'snail']) {
      for (const seed of [3, 17, 40, 77]) {
        for (const topic of ['clockwork', 'tea-house', 'garden', 'post']) {
          const r = mixWith(seed, { dweller: d, topic });
          const living = new Set(r.nodes.filter(isLiving).map((n) => n.id));
          for (const n of r.nodes.filter((x) => isLiving(x) && x.at)) {
            const spec = familySpec(n.family!)!;
            const body = spec.footprint(readParams(spec, n.params)) * 0.6;
            const obstacles = routeObstacles(r.nodes, body, living);
            const home = toVec(n.at![0], n.at![1]);
            const spots = r.nodes
              .filter((o) => o.at && !o.link && !living.has(o.id))
              .map((o) => ({ id: o.id, v: toVec(o.at![0], o.at![1]) }));
            const route = walkRoute({
              family: d,
              home,
              homeLook: toVec(n.at![0], n.at![1] + 0.01),
              obstacles,
              spots,
              seed: 1,
            });
            for (const leg of route.legs) if (leg.kind === 'move') moving++;
            // One expect per walker for its closest pass to any obstacle: the same check as one
            // expect per point, without two million expect calls (they made the test slow).
            let worst = { gap: Infinity, at: -1 };
            for (let i = 0; i <= 400; i++) {
              const st = routeAt(route, (i / 400) * route.period);
              for (const o of obstacles) {
                const gap = angle(st.at, o.v) - o.r;
                if (gap < worst.gap) worst = { gap, at: i };
              }
              checked++;
            }
            expect(worst.gap, `${d} ${topic} ${seed} at ${worst.at}`).toBeGreaterThanOrEqual(-1e-9);
            const a = routeAt(route, 0).at;
            const b = routeAt(route, route.period - 1e-6).at;
            expect(angle(a, b)).toBeLessThan(1e-6);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
    // Most walkers really go somewhere (a crowded street may keep one at home).
    expect(moving).toBeGreaterThan(40);
  });

  it('finds the way round a wall instead of through it', () => {
    const a = toVec(0, 0.5);
    const b = toVec(0.04, 0.5);
    const wall: Obstacle[] = [{ id: 'w', v: toVec(0.02, 0.5), r: 0.05 }];
    const path = findPath(a, b, wall)!;
    expect(path.length).toBeGreaterThan(2);
    for (let i = 1; i < path.length; i++)
      expect(arcDistance(wall[0]!.v, path[i - 1]!, path[i]!)).toBeGreaterThanOrEqual(0.05);
    // Boxed in: no way at all.
    const ring: Obstacle[] = Array.from({ length: 24 }, (_, k) => {
      const t = (k / 24) * Math.PI * 2;
      return { id: `r${k}`, v: toVec(Math.sin(t) * 0.02, 0.5 + Math.cos(t) * 0.04), r: 0.02 };
    });
    expect(findPath(toVec(0, 0.5), toVec(0.2, 0.5), ring)).toBeNull();
  });
});

describe('K7 planet: creatures, finale, secrets, air', () => {
  it('creatures stand on the ground while they walk and hop when tapped', async () => {
    const r = mixWith(77, { dweller: 'dog', topic: 'clockwork' });
    const p = await buildPlanet(r, { materials: plain });
    expect(p.creatures.length).toBeGreaterThan(0);
    expect(p.animated).toBe(true);
    const id = p.creatures[0]!;
    const v = new Vector3();
    const heights: number[] = [];
    for (let t = 0; t < 80; t += 0.5) {
      p.seek({ clock: t });
      heights.push(p.locate(id, v)!.length() - R);
    }
    // Its feet stand where a placed object's base stands (sunk a hair into the curved ground,
    // so the root is always just below the hull radius); sleeping lowers the body further.
    expect(Math.max(...heights)).toBeLessThan(0);
    expect(Math.min(...heights)).toBeGreaterThan(-0.015);
    const moved = new Set(heights.map((h) => h.toFixed(4)));
    expect(moved.size).toBeGreaterThan(1);
    expect(p.tap(id)).toBe('creature');
    p.dispose();
  });

  it('the show ends with the action finale', async () => {
    const r = mixWith(12, { dweller: 'cat', action: 'brews' });
    const p = await buildPlanet(r, { materials: plain });
    expect(p.finaleAt).toBeGreaterThan(0);
    expect(p.showLength).toBeGreaterThan(p.finaleAt);
    expect(p.poke()).toBeCloseTo(p.showLength);
    p.dispose();
  });

  it('a secret opens once, tells the site, and stays shut when it was found before', async () => {
    for (const secret of [
      'comet',
      'tiny-ufo',
      'fireflies',
      'secret-door',
      'bottle-message',
      'whale-cloud',
      'shooting-star',
    ]) {
      const r = mixWith(21, { secret, topic: 'garden' });
      const seen: string[] = [];
      const p = await buildPlanet(r, { materials: plain, onSecret: (k) => seen.push(k) });
      const keeper = p.secretKeeper!;
      expect(keeper).toBe(secretKeeper(r.nodes, secret, r.seed));
      expect(p.tap(keeper)).toBe('secret');
      expect(p.tap(keeper)).toBe(null);
      expect(p.revealSecret()).toBe(false);
      for (let i = 0; i < 200; i++) p.update(0.05, cam, false, 0.05);
      expect(seen).toEqual([secret]);
      p.dispose();
      const q = await buildPlanet(r, { materials: plain, secretFound: true, onSecret: (k) => seen.push(k) });
      expect(q.secretFound).toBe(true);
      expect(q.tap(keeper)).toBe(null);
      expect(seen).toEqual([secret]);
      q.dispose();
    }
    const none = await buildPlanet(mixWith(21, { secret: 'none' }), { materials: plain });
    expect(none.secretKeeper).toBe(null);
    none.dispose();
  });

  it('rain, fireworks and clouds appear only where they belong', async () => {
    const names = async (mix: Partial<PlanetRecipe['mix']>) => {
      const p = await buildPlanet(mixWith(8, mix), { materials: plain });
      const out = new Set<string>();
      p.object.traverse((o) => out.add(o.name));
      const n = (o: string) => out.has(o);
      let particles = 0;
      p.object.traverse((o) => {
        if (o.name === 'particles') particles = (o as unknown as { count: number }).count;
      });
      const res = { particles, clouds: n('clouds'), glow: n('air-glow') };
      p.dispose();
      return res;
    };
    // Rain is 280 drops, fireworks 120 sparks; a calm planet has only its finale (≤ 32).
    expect((await names({ mood: 'rainy' })).particles).toBeGreaterThanOrEqual(280);
    expect((await names({ mood: 'festive' })).particles).toBeGreaterThanOrEqual(120);
    expect((await names({ mood: 'calm-morning' })).particles).toBeLessThanOrEqual(40);
    // Garden (K6d) asks for clouds in its atmosphere.
    const g = await names({ topic: 'garden' });
    expect(g.clouds).toBe(true);
    expect(g.glow).toBe(true);
  });
});
