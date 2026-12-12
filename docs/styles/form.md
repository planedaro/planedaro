# Form: the shape language of a style

Since K6b a style changes not only materials but also shapes, through `StyleSpec.form` and `StyleSpec.hull`. Families never name a style: they read these fields and choose among shapes they already know. Every combination stays inside the family's triangle bound (`FamilySpec.cost`) and footprint, which `packages/kit/test/styles.test.ts` checks for every style and family.

| Field                     | Values                                                                        | Effect                                                            |
| ------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `shading`                 | smooth, flat                                                                  | flat: every part gets faceted normals (folded paper, cut crystal) |
| `radial`                  | 0 or a number                                                                 | sides of round parts; 0 keeps each family's own                   |
| `window`                  | square, arch, round, tall, slit                                               | window shape on houses                                            |
| `roofs`                   | map of gable/hip/dome to gable, hip, dome, stepped, spire, barrel, facet-dome | roof a house gets for its recipe roof                             |
| `tops`                    | map of tank/dome/lookout to tank, dome, lookout, spire, stepped               | top a tower gets for its recipe top                               |
| `studs`                   | rivet, knot, none                                                             | small studs on metal parts                                        |
| `bands`                   | band, none                                                                    | horizontal bands on houses and towers                             |
| `crown`                   | lump, facet, shard, pompom, topiary                                           | tree crown shape                                                  |
| `ornament`                | none, fins                                                                    | fins: vertical trim strips on house fronts                        |
| `outline`, `outlineColor` | thickness (0 = none), colour                                                  | ink outline shells (inverted hull), within the triangle bound     |
| `glass`                   | `{ day, night }`                                                              | how strongly window glass glows                                   |
| `hull`                    | `{ segments, shading }`                                                       | planet sphere detail (16 to 128) and shading                      |

The recipe does not change: a house with roof `dome` is still stored as `dome`; the style decides how it looks. So one recipe can be shown in any style.

## Styles

steam-copper, ink, origami, art-deco, crystal, stone-clay, neon-night, knit.
