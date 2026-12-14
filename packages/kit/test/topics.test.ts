import { describe, expect, it } from 'vitest';
import { Box3, MeshStandardMaterial, Object3D, Raycaster, Triangle, Vector3, type Mesh } from 'three';
import { LIMITS, validatePlanet, type PlanetNode, type PlanetRecipe } from '../src/core/index';
import { misfitSlotChildren, placementProblems, slotsOf } from '../src/edit/index';
import {
  HULL_RADIUS,
  SHELF_BOARD,
  SHELF_LEVEL,
  availableStyles,
  availableTopics,
  examplePlanet,
  familySpec,
  mixPlanet,
  readParams,
  rollCards,
  showActions,
  slotPosition,
  toVec,
  topicRule,
  type FillRule,
  type Params,
  type TopicRule,
} from '../src/mixer/index';
import { placeOnSurface } from '../src/craft/place';
import frozen from '../../../fixtures/topic-planets.json';
import { buildPlanet, type MaterialSource } from '../src/planet/index';

// K6d: topic rules. Each topic is a small town around one landmark (the hero), with the things
// the topic is about on a square in front of it and small neighbourhoods around. Furniture is
// filled with sets that belong together, and every filled thing really stands on what holds it.

const R = HULL_RADIUS;
const plain: MaterialSource = async () => new MeshStandardMaterial();
const FRONT = new Vector3(...toVec(0, 0.78));
const base = examplePlanet();
const TOPICS = availableTopics();
const STYLES = availableStyles();
const SEEDS = [3, 101, 2024, 77_777, 424_242, 9_001];

function mixed(topic: string, seed: number, style = STYLES[seed % STYLES.length]!): PlanetRecipe {
  return mixPlanet({ seed, mix: { ...base.mix, topic, style }, palette: base.palette }).recipe;
}

const vec = (n: PlanetNode) => new Vector3(...toVec(n.at![0], n.at![1]));
const radiusOf = (n: PlanetNode) => {
  const spec = familySpec(n.family!)!;
  return spec.footprint(readParams(spec, n.params)) * n.scale;
};
const standing = (r: PlanetRecipe) => r.nodes.filter((n) => n.at && !n.link);
/** The hero, as the topic show finds it: the first standing object. */
const heroOf = (r: PlanetRecipe) => standing(r)[0]!;
const matches = (n: PlanetNode, fixed: Params = {}) =>
  Object.entries(fixed).every(([k, v]) => n.params[k] === v);

/** The fill rules that could have filled this node (its group's, or the hero's). */
function fillsFor(rule: TopicRule, n: PlanetNode, hero: boolean): FillRule[] {
  const out: FillRule[] = [];
  if (hero && rule.hero.fill) out.push(rule.hero.fill);
  for (const g of rule.groups) if (g.fill && g.family === n.family && matches(n, g.fixed)) out.push(g.fill);
  return out;
}

const childrenOf = (r: PlanetRecipe, n: PlanetNode) =>
  Object.values(n.slots)
    .flat()
    .map((id) => r.nodes.find((x) => x.id === id)!);

describe('topic rules are complete', () => {
  it('every topic is built, and its show only asks for actions its families have', () => {
    expect(TOPICS).toHaveLength(16);
    for (const t of TOPICS) {
      const rule = topicRule(t);
      expect(rule.id).toBe(t);
      if (t === 'clockwork') continue; // K3 rule: no atmosphere, the K3 show
      expect(rule.show, t).toBeTruthy();
      expect(rule.atmosphere, t).toBeTruthy();
      expect(showActions(rule.hero.family), t).toContain(rule.show!.hero);
      for (const w of rule.show!.waves) expect(showActions(w.family), `${t} ${w.family}`).toContain(w.do);
      for (const set of [rule.hero.fill, ...rule.groups.map((g) => g.fill)].flatMap((f) => f?.sets ?? []))
        for (const item of set) expect(familySpec(item.family)?.small, `${t} ${item.family}`).toBe(true);
    }
  });
});

describe('every topic planet', () => {
  it('passes the validator unchanged, has no placement problem and no misfit in a slot', () => {
    for (const t of TOPICS)
      for (const seed of SEEDS) {
        const r = mixed(t, seed);
        const v = validatePlanet(r);
        expect(v.warnings, `${t} ${seed}`).toEqual([]);
        expect(v.recipe, `${t} ${seed}`).toEqual(r);
        expect(placementProblems(r.nodes), `${t} ${seed}`).toEqual([]);
        expect(misfitSlotChildren(r.nodes).size, `${t} ${seed}`).toBe(0);
        // No more than three objects in one cell (the same cap the validator keeps).
        expect(r.nodes.length, `${t} ${seed}`).toBeLessThanOrEqual(LIMITS.nodes);
      }
  });

  it('no desk or shelf is left bare, and each holds one set that belongs to its topic', () => {
    for (const t of TOPICS) {
      const rule = topicRule(t);
      let filled = 0;
      for (const seed of SEEDS) {
        const r = mixed(t, seed);
        const hero = heroOf(r);
        for (const n of r.nodes) {
          const rules = fillsFor(rule, n, n === hero);
          if (n.family === 'desk' || n.family === 'shelf')
            // A desk or a shelf a topic places always has a fill rule…
            expect(rules.length, `${t} ${seed} ${n.family} ${JSON.stringify(n.params)}`).toBeGreaterThan(0);
          // A house in a filled group may also come from the same family's unfilled group (the
          // back houses): only furniture that holds something must hold something on every slot.
          if (!rules.length || (n.family !== 'desk' && n.family !== 'shelf' && !childrenOf(r, n).length))
            continue;
          // …and every slot of it holds at least one thing.
          for (const s of slotsOf(n))
            expect(n.slots[s.name]?.length ?? 0, `${t} ${seed} ${n.family} ${s.name}`).toBeGreaterThan(0);
          // What sits on one slot comes from one set of the rule (a reading desk does not get a teapot).
          for (const s of slotsOf(n)) {
            const fams = (n.slots[s.name] ?? []).map((id) => r.nodes.find((x) => x.id === id)!.family!);
            const ok = rules.some((f) =>
              f.sets.some((set) => fams.every((fa) => set.some((i) => i.family === fa))),
            );
            expect(ok, `${t} ${seed} ${n.family} ${s.name}: ${fams.join(',')}`).toBe(true);
          }
          filled++;
        }
      }
      if (rule.hero.fill || rule.groups.some((g) => g.fill)) expect(filled, t).toBeGreaterThan(0);
    }
  });

  it('the hero is the topic landmark and stands at the front centre', () => {
    for (const t of TOPICS)
      for (const seed of SEEDS) {
        const r = mixed(t, seed);
        const hero = heroOf(r);
        expect(hero.family, `${t} ${seed}`).toBe(topicRule(t).hero.family);
        expect(vec(hero).angleTo(FRONT), `${t} ${seed}`).toBeLessThan(0.002);
      }
  });

  it('the plaza groups stand close around the hero', () => {
    for (const t of TOPICS) {
      const rule = topicRule(t);
      const plaza = rule.groups.filter((g) => g.zone === 'plaza');
      for (const seed of SEEDS) {
        const r = mixed(t, seed);
        const hero = heroOf(r);
        for (const n of standing(r)) {
          if (n === hero || !plaza.some((g) => g.family === n.family && matches(n, g.fixed))) continue;
          // Could also come from another group of the same family: only plaza-only families count.
          if (rule.groups.some((g) => g.zone !== 'plaza' && g.family === n.family && matches(n, g.fixed)))
            continue;
          const max = (radiusOf(hero) + 0.2 * R + 0.002) / R;
          expect(vec(n).angleTo(vec(hero)), `${t} ${seed} ${n.family}`).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it('chairs that join a desk, a gramophone or a stage turn to face it', () => {
    for (const t of TOPICS) {
      const rule = topicRule(t);
      const facing = rule.groups.filter((g) => g.face);
      if (!facing.length) continue;
      let chairs = 0;
      for (const seed of SEEDS) {
        const r = mixed(t, seed);
        for (const g of facing) {
          const anchors = standing(r).filter((n) => g.near!.includes(n.family!));
          for (const n of standing(r).filter((x) => x.family === g.family && matches(x, g.fixed))) {
            // The chair's front is its local +z (the back rest is at −z), after the real surface transform.
            const o = placeOnSurface(new Object3D(), n.at![0], n.at![1], R, n.rot);
            const up = vec(n);
            const front = new Vector3(0, 0, 1).applyQuaternion(o.quaternion).projectOnPlane(up).normalize();
            const angles = anchors
              .filter((a) => vec(a).angleTo(up) < (radiusOf(a) + radiusOf(n) + 0.02) / R)
              .map((a) => front.angleTo(vec(a).sub(up).projectOnPlane(up).normalize()));
            expect(angles.length, `${t} ${seed}: a facing chair with nothing next to it`).toBeGreaterThan(0);
            // The recipe keeps rot on a 0.01 grid (3.6°): half a step plus rounding.
            expect(Math.min(...angles) * (180 / Math.PI), `${t} ${seed}`).toBeLessThan(2.5);
            chairs++;
          }
        }
      }
      expect(chairs, t).toBeGreaterThan(0);
    }
  });

  it('palettes and times of day come from the topic when the cards are rolled', () => {
    const cards = { mix: base.mix, palette: base.palette };
    const seen = new Set<string>();
    for (let s = 0; s < 400; s++) {
      const c = rollCards(cards, new Set(), s);
      seen.add(c.mix.topic);
      const air = topicRule(c.mix.topic).atmosphere;
      if (!air) continue;
      expect(
        air.palettes.some((p) => p.main === c.palette.main && p.accent === c.palette.accent),
        `${s}`,
      ).toBe(true);
      expect(air.moods, `${s} ${c.mix.topic}`).toContain(c.mix.mood);
    }
    expect(seen.size).toBe(16);
  });

  it('keeps the topic air in the recipe and builds a valid show', () => {
    for (const t of TOPICS) {
      const rule = topicRule(t);
      for (const seed of SEEDS.slice(0, 3)) {
        const r = mixed(t, seed);
        if (rule.atmosphere) {
          expect(r.atmosphere.glow, t).toBe(rule.atmosphere.glow);
          expect(r.atmosphere.clouds, t).toBe(rule.atmosphere.clouds);
        }
        expect(r.show.length, t).toBeGreaterThan(0);
        expect(r.show.length, t).toBeLessThanOrEqual(12);
        const ids = new Set(r.nodes.map((n) => n.id));
        let last = 0;
        for (const c of r.show) {
          expect(ids.has(c.node), t).toBe(true);
          expect(c.t, t).toBeGreaterThanOrEqual(last);
          expect(c.t, t).toBeLessThanOrEqual(LIMITS.showSeconds);
          last = c.t;
        }
        if (rule.show) expect(r.show[0], t).toEqual({ t: 0, node: heroOf(r).id, do: rule.show.hero });
      }
    }
  });
});

// --- real geometry: what sits in a slot stands on it, inside it, apart from its neighbours

function meshesOf(o: Object3D, owner: Object3D): Mesh[] {
  // Meshes whose nearest named object (a family object) is `owner`.
  const out: Mesh[] = [];
  o.traverse((x) => {
    if (!(x as Mesh).isMesh) return;
    let p: Object3D | null = x;
    while (p && !p.name.includes(':')) p = p.parent;
    if (p === owner) out.push(x as Mesh);
  });
  return out;
}

/** Triangles of meshes, in world space. */
function trianglesOf(meshes: Mesh[]): Triangle[] {
  const out: Triangle[] = [];
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const idx = m.geometry.getIndex();
    const count = idx ? idx.count : pos.count;
    const at = (k: number) =>
      new Vector3().fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld);
    for (let k = 0; k < count; k += 3) out.push(new Triangle(at(k), at(k + 1), at(k + 2)));
  }
  return out;
}

function baseVertices(meshes: Mesh[], minY: number): Vector3[] {
  const out: Vector3[] = [];
  const v = new Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (v.y < minY + 0.0006) out.push(v.clone());
    }
  }
  return out;
}

describe('size order, built', () => {
  // A tower is thin and a table is wide, so the footprint alone says little: compare the real
  // size (the diagonal of the built bounding box, times the object's scale).
  it('the hero is bigger than every thing on its square', async () => {
    for (const t of TOPICS) {
      const plaza = topicRule(t).groups.filter((g) => g.zone === 'plaza');
      for (const seed of SEEDS.slice(0, 2)) {
        const r = mixed(t, seed);
        const p = await buildPlanet(r, { materials: plain });
        const size = (n: PlanetNode) => {
          const g = p.ghost(n.id)!;
          g.object.position.set(0, 0, 0);
          g.object.quaternion.identity();
          g.object.scale.setScalar(1);
          g.object.updateMatrixWorld(true);
          const d = new Box3().setFromObject(g.object, true).getSize(new Vector3()).length() * n.scale;
          g.dispose();
          return d;
        };
        const hero = heroOf(r);
        const hs = size(hero);
        for (const n of standing(r))
          if (n !== hero && plaza.some((g) => g.family === n.family && matches(n, g.fixed)))
            expect(size(n), `${t} ${seed} ${n.family}`).toBeLessThan(hs);
        p.dispose();
      }
    }
  }, 120_000);
});

describe('filled furniture, built', () => {
  for (const t of TOPICS) {
    const rule = topicRule(t);
    if (!rule.hero.fill && !rule.groups.some((g) => g.fill)) continue;
    it(`${t}: things stand on their furniture, inside it and apart`, async () => {
      let checked = 0;
      for (const seed of SEEDS.slice(0, 3)) {
        const r = mixed(t, seed);
        const p = await buildPlanet(r, { materials: plain });
        for (const n of r.nodes) {
          if (!childrenOf(r, n).length) continue;
          const g = p.ghost(n.id)!;
          const tree = g.object;
          tree.position.set(0, 0, 0);
          tree.quaternion.identity();
          tree.scale.setScalar(1);
          tree.updateMatrixWorld(true);
          const own = meshesOf(tree, tree);
          const ownTris = trianglesOf(own);
          const rc = new Raycaster();
          for (const s of slotsOf(n)) {
            const boxes: Box3[] = [];
            (n.slots[s.name] ?? []).forEach((cid, i) => {
              const c = tree.children.find((x) => x.name.endsWith(`:${cid}`))!;
              const label = `${t} ${seed} ${n.family} ${s.name} #${i} ${c.name}`;
              const box = new Box3().setFromObject(c, true);
              const seat = new Vector3(...slotPosition(s, i));
              // Its lowest point is on the seat: not floating, not sunk in.
              expect(Math.abs(box.min.y - seat.y), label).toBeLessThan(0.0006);
              // Below each of its base points there is furniture, right there (no overhang).
              for (const b of baseVertices(meshesOf(c, c), box.min.y)) {
                rc.set(new Vector3(b.x, b.y + 0.001, b.z), new Vector3(0, -1, 0));
                const hit = rc.intersectObjects(own, false)[0];
                expect(hit, `${label}: nothing under ${b.x.toFixed(4)},${b.z.toFixed(4)}`).toBeTruthy();
                expect(hit!.distance, label).toBeLessThan(0.0025);
              }
              // Nothing of the furniture cuts into it: no window frame through a plant, no board
              // through a book (its box, a hair smaller than itself, meets no triangle).
              const inner = box.clone().expandByScalar(-0.0004);
              const cut = ownTris.find((tri) => inner.intersectsTriangle(tri));
              expect(cut, `${label}: the furniture cuts into it`).toBeUndefined();
              // On a shelf it stays under the board above.
              if (n.family === 'shelf')
                expect(box.max.y, label).toBeLessThanOrEqual(seat.y + SHELF_LEVEL - SHELF_BOARD);
              boxes.push(box);
              checked++;
            });
            // Neighbours in a row do not touch.
            for (let a = 0; a < boxes.length; a++)
              for (let b = a + 1; b < boxes.length; b++) {
                const A = boxes[a]!;
                const B = boxes[b]!;
                const apart =
                  A.max.x <= B.min.x || B.max.x <= A.min.x || A.max.z <= B.min.z || B.max.z <= A.min.z;
                expect(apart, `${t} ${seed} ${n.family} ${s.name} ${a}/${b}`).toBe(true);
              }
          }
          g.dispose();
        }
        p.dispose();
      }
      expect(checked, t).toBeGreaterThan(0);
    }, 60_000);
  }
});

describe('frozen topic planets (fixtures/topic-planets.json, for the screenshot tests)', () => {
  const planets = frozen.planets as unknown as PlanetRecipe[];
  it('cover every topic, every style at least twice, and pass the validator unchanged', () => {
    expect(planets).toHaveLength(20);
    expect(new Set(planets.map((p) => p.mix.topic))).toEqual(new Set(TOPICS));
    for (const st of STYLES)
      expect(planets.filter((p) => p.mix.style === st).length, st).toBeGreaterThanOrEqual(2);
    for (const p of planets) {
      const v = validatePlanet(p);
      expect(v.warnings, p.name).toEqual([]);
      expect(v.recipe, p.name).toEqual(p);
    }
  });

  it('build every object within the triangle budget', async () => {
    for (const r of planets) {
      const p = await buildPlanet(r, { materials: plain });
      expect(p.stats.built, r.name).toBe(r.nodes.length);
      expect(p.stats.triangles, r.name).toBeLessThanOrEqual(150_000);
      p.dispose();
    }
  }, 120_000);
});
