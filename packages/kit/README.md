# @planedaro/kit

Seeded, framework-free planet and galaxy builder for [three.js](https://threejs.org).

> Status: early development (milestone K1: core). Nothing is published yet and the API will change.

The same recipe always gives the same planet, on every device. Planets are built from a small JSON recipe: a mixer of cards (topic, style, dweller, ...), objects placed on the surface, and your own drawings turned into 3D objects. The library adds the craft layer (bevels, painted materials, wear, lights) so every planet looks detailed.

## Entry points

| Import                   | What                                                        | Needs three.js |
| ------------------------ | ----------------------------------------------------------- | -------------- |
| `@planedaro/kit/core`    | Recipes, validation, share codes, seeded RNG, derived facts | no             |
| `@planedaro/kit/locales` | Turkish and English texts (`tr`, `en`)                      | no             |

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

## License

MIT
