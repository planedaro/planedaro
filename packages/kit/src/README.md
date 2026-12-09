# Source layout

Folders are added as each milestone lands. The planned layout:

| Folder       | Purpose                                                                              | Imports three.js |
| ------------ | ------------------------------------------------------------------------------------ | ---------------- |
| `core/`      | Recipe schema, validator, migrations, share codes, seeded RNG, noise, derived facts  | no               |
| `mixer/`     | Cards → recipe; style and topic rules                                                | no               |
| `craft/`     | Craft layer: bevels, wear, grime, small repeats, light rules                         | yes              |
| `materials/` | Material painters (TSL + canvas), colour slots, tinting                              | yes              |
| `shapes/`    | Primitives: box, cylinder, extrude, lathe, inflate, tube, paper cut-out, carve       | yes              |
| `families/`  | Object families (house, tree, desk, lamp, mug, ...) as generators                    | yes              |
| `sketch/`    | Stroke cleanup, symmetry, recognition (worker + model), class rules, sketch → object | partly           |
| `motion/`    | Behaviours and the poke-show timeline                                                | yes              |
| `planet/`    | Build a planet from a recipe, placement, slots, LOD                                  | yes              |
| `galaxy/`    | Galaxy scene, centre, orbits, detail that grows as you zoom in                       | yes              |
| `card/`      | Birth card SVG                                                                       | no               |
| `export/`    | PNG, GLB, JSON                                                                       | yes              |
| `element/`   | `<planedaro-planet>` web component                                                   | yes              |
| `locales/`   | `tr`, `en`                                                                           | no               |

Rules (checked by `pnpm check:boundaries`):

- `core/`, `mixer/` and `card/` never import `three`.
- Nothing in `packages/kit` imports from `apps/`.
- Randomness always comes from the seeded RNG (`Math.random` is a lint error).
