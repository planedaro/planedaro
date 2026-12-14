/**
 * Family builders by id. Each pairs with a parameter schema in `mixer/families.ts`.
 */
import { dropGroundFaces, type FamilyBuilder } from './parts';
import { buildHouse } from './house';
import { buildTower } from './tower';
import { buildPipe } from './pipe';
import { buildClock } from './clock';
import { buildLantern } from './lantern';
import { buildTree } from './tree';
import { buildCrate } from './crate';
import { buildPot } from './pot';
import { buildBridge, buildFence } from './connectors';
import { buildBush, buildFlower, buildRock } from './garden';
import {
  buildBook,
  buildTools,
  buildChair,
  buildDesk,
  buildLamp,
  buildMug,
  buildShelf,
  buildTeapot,
} from './furniture';
import { buildAntenna, buildBirdhouse, buildFlag, buildMailbox, buildPole, buildSign } from './street';
import { buildGreenhouse, buildStairs, buildTent, buildWindmill } from './structures';
import { buildBalloon, buildBoat, buildWagon } from './vehicles';
import { buildForge, buildGramophone, buildTelescope } from './heroes';
import {
  buildBirdFlock,
  buildBowl,
  buildCat,
  buildDog,
  buildFishSchool,
  buildFox,
  buildOwl,
  buildRobot,
  buildSnail,
} from './creatures';

export * from './parts';
export * from './form';
export { ell, limb, flockOffset, FLOCK_SPACING, SCHOOL_RADIUS } from './creatures';
export { buildHouse, buildTower, buildPipe, buildClock, buildLantern, buildTree, buildCrate, buildPot };
export {
  buildAntenna,
  buildBalloon,
  buildBirdFlock,
  buildBirdhouse,
  buildBowl,
  buildCat,
  buildDog,
  buildFishSchool,
  buildFox,
  buildOwl,
  buildRobot,
  buildSnail,
  buildBoat,
  buildBook,
  buildBridge,
  buildBush,
  buildChair,
  buildDesk,
  buildFence,
  buildFlag,
  buildFlower,
  buildForge,
  buildGramophone,
  buildGreenhouse,
  buildLamp,
  buildMailbox,
  buildMug,
  buildPole,
  buildRock,
  buildShelf,
  buildSign,
  buildStairs,
  buildTeapot,
  buildTelescope,
  buildTent,
  buildWagon,
  buildWindmill,
};

/** K6c builders lose the triangles that face down onto the ground (see dropGroundFaces). */
const grounded =
  (build: FamilyBuilder): FamilyBuilder =>
  (p, c) => {
    const o = build(p, c);
    dropGroundFaces(o);
    return o;
  };

const BUILDERS = new Map<string, FamilyBuilder>([
  ['house', buildHouse],
  ['tower', buildTower],
  ['pipe', buildPipe],
  ['clock', buildClock],
  ['lantern', buildLantern],
  ['tree', buildTree],
  ['crate', buildCrate],
  ['pot', buildPot],
  // K6c
  ['bridge', buildBridge],
  ['fence', buildFence],
  ['pole', grounded(buildPole)],
  ['tent', grounded(buildTent)],
  ['greenhouse', grounded(buildGreenhouse)],
  ['windmill', grounded(buildWindmill)],
  ['bush', grounded(buildBush)],
  ['flower', grounded(buildFlower)],
  ['rock', grounded(buildRock)],
  ['desk', grounded(buildDesk)],
  ['chair', grounded(buildChair)],
  ['shelf', grounded(buildShelf)],
  ['lamp', grounded(buildLamp)],
  ['book', grounded(buildBook)],
  ['mug', grounded(buildMug)],
  ['teapot', grounded(buildTeapot)],
  ['sign', grounded(buildSign)],
  ['flag', grounded(buildFlag)],
  ['antenna', grounded(buildAntenna)],
  ['stairs', grounded(buildStairs)],
  ['wagon', grounded(buildWagon)],
  ['balloon', grounded(buildBalloon)],
  ['birdhouse', grounded(buildBirdhouse)],
  ['telescope', grounded(buildTelescope)],
  ['boat', grounded(buildBoat)],
  ['forge', grounded(buildForge)],
  ['gramophone', grounded(buildGramophone)],
  ['mailbox', grounded(buildMailbox)],
  // K6d
  ['tools', grounded(buildTools)],
  // K7 (creatures keep their undersides: they lift off the ground when they walk, sit or fly)
  ['cat', buildCat],
  ['dog', buildDog],
  ['robot', buildRobot],
  ['bird', buildBirdFlock],
  ['fox', buildFox],
  ['fish', buildFishSchool],
  ['owl', buildOwl],
  ['snail', buildSnail],
  ['bowl', grounded(buildBowl)],
]);

/** The builder function of a family id, or undefined when no builder is registered. */
export function familyBuilder(id: string): FamilyBuilder | undefined {
  return BUILDERS.get(id);
}

/** Adds or replaces a builder (pair it with `registerFamilySpec` and `register({ families })`). */
export function registerFamilyBuilder(id: string, build: FamilyBuilder): void {
  BUILDERS.set(id, build);
}
