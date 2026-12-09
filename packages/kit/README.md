# @planedaro/kit

Seeded, framework-free planet and galaxy builder for [three.js](https://threejs.org).

> Status: early development (milestone K2: craft layer). Nothing is published yet and the API will change.

The same recipe always gives the same planet, on every device. Planets are built from a small JSON recipe: a mixer of cards (topic, style, dweller, ...), objects placed on the surface, and your own drawings turned into 3D objects. The library adds the craft layer (bevels, painted materials, wear, lights) so every planet looks detailed.

## Entry points

| Import                        | What                                                                                                        | Needs three.js            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------- |
| `@planedaro/kit/core`         | Recipes, validation, share codes, seeded RNG, derived facts                                                 | no                        |
| `@planedaro/kit/locales`      | Turkish and English texts (`tr`, `en`)                                                                      | no                        |
| `@planedaro/kit/materials`    | Material painters (worn copper, cut stone, paper collage, knit, …) and `makeMaterial`                       | painting no, material yes |
| `@planedaro/kit/shapes`       | Bevelled primitives, extrude, lathe, inflate, tube, paper cut-out, carve (manifold-3d)                      | yes                       |
| `@planedaro/kit/craft`        | Surface placement, rivet and window rows, warm lights and night glow, weathering, baker, studio environment | yes                       |
| `@planedaro/kit/paint-worker` | Worker entry for painting off the main thread                                                               | no                        |

More entry points (`planet`, `sketch`, `galaxy`, `card`, `export`, `element`, ...) arrive with later milestones.

## Core in short

```ts
import { validatePlanet, encodePlanet, decodePlanet, derive } from '@planedaro/kit/core';
import { en } from '@planedaro/kit/locales';

// Anything in, a safe recipe out (never throws).
const { recipe, warnings } = validatePlanet(JSON.parse(text));

// Share code for links: "p2." + base64url(deflate(JSON without defaults)).
const { code, linkSafe } = await encodePlanet(recipe);
const back = await decodePlanet(code); // null if it is not a planet code

// Birth-card facts: catalogue number, constellation, sign, temperament, motto, alt text.
const facts = derive(recipe, en);
```

Custom ids (your own families, motions, materials) can be added at runtime with `register()`; the validator then accepts them.

## Materials in short

```ts
import { createPainter, makeMaterial } from '@planedaro/kit/materials';

const worker = new Worker(new URL('@planedaro/kit/paint-worker', import.meta.url), { type: 'module' });
const painter = createPainter(worker);
const maps = await painter.paint({
  material: 'copper-plates',
  main: '#b5673a',
  accent: '#c9a24e',
  wear: 0.4,
  seed: 1,
});
const material = makeMaterial(maps); // MeshStandardMaterial: WebGPU, WebGL 2 and glTF export
```

Every painter derives its shadows, highlights, grime and patina from the colours you pick, so any colour works.

## License

MIT
