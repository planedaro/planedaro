# @planedaro/kit

Seeded, framework-free planet and galaxy builder for [three.js](https://threejs.org).

> Status: early development (milestone K0). Nothing is published yet and the API will change.

The same recipe always gives the same planet, on every device. Planets are built from a small JSON recipe: a mixer of cards (topic, style, dweller, ...), objects placed on the surface, and your own drawings turned into 3D objects. The library adds the craft layer (bevels, painted materials, wear, lights) so every planet looks detailed.

## Entry points

| Import                | What                                                        | Needs three.js |
| --------------------- | ----------------------------------------------------------- | -------------- |
| `@planedaro/kit/core` | Recipes, validation, share codes, seeded RNG, derived facts | no             |

More entry points (`planet`, `sketch`, `galaxy`, `card`, `export`, `element`, ...) arrive with later milestones.

## License

MIT
