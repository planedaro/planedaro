# @planedaro/kit

Seeded, framework-free planet and galaxy builder for [three.js](https://threejs.org).

> Status: 0.1.0, an internal release. Nothing is published yet and the API may still change.
>
> Full documentation, guides, the API reference and a live playground: <https://planedaro.github.io/planedaro/> (English and Turkish).

The same recipe always gives the same planet, on every device. Planets are built from a small JSON recipe: a mixer of cards (topic, style, dweller, ...), objects placed on the surface, and your own drawings turned into 3D objects. The library adds the craft layer (bevels, painted materials, wear, lights) so every planet looks detailed.

## Entry points

| Import                        | What                                                                                                        | Needs three.js            |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------- |
| `@planedaro/kit/core`         | Recipes, validation, share codes, seeded RNG, derived facts, galaxy recipes, `readPlanet`/`readGalaxy`      | no                        |
| `@planedaro/kit/locales`      | Turkish and English texts (`tr`, `en`)                                                                      | no                        |
| `@planedaro/kit/mixer`        | Cards → recipe: styles, object families, topics, placement, triangle budget, the sample planet              | no                        |
| `@planedaro/kit/edit`         | Touch and edit: one operation at a time on a recipe, with undo and redo                                     | no                        |
| `@planedaro/kit/card`         | Birth card and galaxy card as SVG text                                                                      | no                        |
| `@planedaro/kit/card-font`    | The card font (Texturina), for PNG cards                                                                    | no                        |
| `@planedaro/kit/materials`    | Material painters (worn copper, cut stone, paper collage, knit, …) and `makeMaterial`                       | painting no, material yes |
| `@planedaro/kit/paint-worker` | Worker entry for painting off the main thread                                                               | no                        |
| `@planedaro/kit/shapes`       | Bevelled primitives, extrude, lathe, inflate, tube, paper cut-out, carve (manifold-3d)                      | yes                       |
| `@planedaro/kit/craft`        | Surface placement, rivet and window rows, warm lights and night glow, weathering, baker, studio environment | yes                       |
| `@planedaro/kit/planet`       | `buildPlanet(recipe)`: hull, objects, rings, moons, lights, steam, moods, dwellers; `dispose()`             | yes                       |
| `@planedaro/kit/export`       | GLB model (byte-identical everywhere) and PNG encoder; also runs in Node                                    | core only                 |
| `@planedaro/kit/view`         | Standard stage, the page's shared renderer and frame loop, planet PNG, PNG cards                            | yes                       |
| `@planedaro/kit/galaxy`       | Galaxy view with four levels of detail                                                                      | yes                       |
| `@planedaro/kit/packs/cute`   | The cute and toy pack: sweets, toys, small friends, faces, four styles, three topics                        | yes                       |
| `@planedaro/kit/element`      | `<planedaro-planet>` and `<planedaro-galaxy>` web components                                                | yes                       |

A single-file build of the elements for a plain `<script type="module">` tag is in `dist/planedaro-element.js`.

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

Custom ids (your own families, motions, materials) can be added at runtime with `register()`; the validator then accepts them. A whole theme (families with their builders, styles, topics, names) goes in as one content pack with `registerPack()` or `offerPack()`; see the packs guide in the docs.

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

## Mixer and planet in short

```ts
import { examplePlanet, mixPlanet, rollCards } from '@planedaro/kit/mixer';
import { buildPlanet, paintedMaterials } from '@planedaro/kit/planet';

// Cards in, a valid recipe out. Locked cards keep their value when you roll again.
const sample = examplePlanet(); // "Buhar Dairesi"
const cards = rollCards({ mix: sample.mix, palette: sample.palette }, new Set(['climate']), 42);
const { recipe, notes } = mixPlanet({ seed: 42, ...cards, name: 'My planet' });

// Build it (painter from the materials example above). Still by default: pass playing = true
// to update() only while the planet spins, so an idle page draws nothing.
const planet = await buildPlanet(recipe, { materials: paintedMaterials(painter) });
scene.add(planet.object);
planet.update(dt, camera, playing);
planet.dispose(); // before building the next one
```

Every planet stays within 150,000 triangles, whatever recipe it comes from. The mixer plans with each family's upper bound and leaves out what would not fit (listed in `notes`); `buildPlanet` validates the recipe it gets and counts each object as it builds it, leaving out any that would go over (`stats.overBudget`), so a hostile share link cannot build a planet too heavy to draw.

The same seed gives the same recipe in every browser: recipe code uses only exact arithmetic (`dsin`, `dcos`, `datan2`, … in `@planedaro/kit/core` instead of `Math.sin`, which engines round differently). `fingerprint()` from `@planedaro/kit/mixer` returns a short code that must be the same everywhere; the lab checks it against Node. Style notes: [docs/styles/steam-copper.md](../../docs/styles/steam-copper.md).

## License

MIT
