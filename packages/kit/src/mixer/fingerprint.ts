import { dacos, datan2, dcos, dsin } from '../core/dmath';
import { hash32, makeRng } from '../core/rng';
import { toVec } from '../core/sphere';
import { examplePlanet, mixPlanet, rollCards } from './mix';
import { familySpec, readParams } from './families';
import { routeAt, routeObstacles, walkRoute } from './route';

/**
 * A short code that changes if this engine computes recipes differently: deterministic maths
 * on 1,000 inputs plus 20 mixed planets. Every browser and Node must give the same code (the
 * lab e2e test compares the browser's code with Node's).
 */
export function fingerprint(): string {
  const rng = makeRng(3);
  const maths: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const x = rng.float(-20, 20);
    maths.push(dsin(x), dcos(x), datan2(x, 1.5), dacos(x / 20));
  }
  const sample = examplePlanet();
  let cards = { mix: sample.mix, palette: sample.palette };
  const recipes: number[] = [];
  for (let i = 0; i < 20; i++) {
    cards = rollCards(cards, new Set(), 500 + i);
    recipes.push(hash32(JSON.stringify(mixPlanet({ seed: 7000 + i * 13, ...cards }).recipe)));
  }
  return `${hash32(maths.join(',')).toString(36)}-${hash32(recipes.join(',')).toString(36)}`;
}

/**
 * K7: a short code for the dwellers' routes. Mixes planets with every walker on four topics,
 * works out each walker's loop the way the planet builder does, and hashes where it is at 60
 * moments. Routes use exact maths only, so every browser must give Node's code.
 */
export function livingFingerprint(): string {
  const sample = examplePlanet();
  const out: number[] = [];
  for (const dweller of ['cat', 'dog', 'fox', 'robot', 'snail'])
    for (const topic of ['clockwork', 'garden', 'post', 'tea-house']) {
      const r = mixPlanet({
        seed: 900 + out.length,
        mix: { ...sample.mix, dweller, topic },
        palette: sample.palette,
      }).recipe;
      const living = new Set(r.nodes.filter((n) => familySpec(n.family ?? '')?.creature).map((n) => n.id));
      for (const n of r.nodes) {
        if (!living.has(n.id) || !n.at) continue;
        const spec = familySpec(n.family!)!;
        const obstacles = routeObstacles(r.nodes, spec.footprint(readParams(spec, n.params)) * 0.6, living);
        const home = toVec(n.at[0], n.at[1]);
        const spots = r.nodes
          .filter((o) => o.at && !o.link && !living.has(o.id))
          .map((o) => ({ id: o.id, v: toVec(o.at![0], o.at![1]) }));
        const route = walkRoute({
          family: dweller,
          home,
          homeLook: toVec(n.at[0], n.at[1] + 0.01),
          obstacles,
          spots,
          seed: hash32(n.id),
        });
        const pts: number[] = [route.period];
        for (let i = 0; i < 60; i++) pts.push(...routeAt(route, (i / 60) * route.period).at);
        out.push(hash32(pts.join(',')));
      }
      out.push(hash32(JSON.stringify(r.nodes)));
    }
  return hash32(out.join(',')).toString(36);
}
