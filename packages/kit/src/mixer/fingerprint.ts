import { dacos, datan2, dcos, dsin } from '../core/dmath';
import { hash32, makeRng } from '../core/rng';
import { examplePlanet, mixPlanet, rollCards } from './mix';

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
