# Style: steam-copper

The first Planedaro style (milestone K3). A small riveted town on a copper planet: brick and plaster houses, water towers, a clock tower at the front, brass pipes between the buildings, gas lanterns and round little trees. Warm light, slow gears, steam from the chimneys.

## Materials

Every object part asks for a material **role**; the style decides which painter and colours fill it. Colours follow the planet's palette (`main`, `accent`), so any palette works.

| Role      | Painter       | Used for                         |
| --------- | ------------- | -------------------------------- |
| `wall`    | brick         | house walls, clock tower         |
| `wallAlt` | plaster       | plaster houses, panels           |
| `roof`    | roof-tiles    | gable and hip roofs              |
| `metal`   | copper-plates | tanks, domes, pipes              |
| `trim`    | brass         | bands, flanges, rivets, lanterns |
| `wood`    | wood          | doors, shutters, lookout floors  |
| `foliage` | moss          | tree crowns                      |
| `stone`   | stone-plates  | bases, planters, pipe feet       |

See `STEAM_COPPER` in `packages/kit/src/mixer/styles.ts` for the exact colours and how far each role follows the palette.

## Hull by climate

| Climate    | Hull painter  |
| ---------- | ------------- |
| stone      | copper-plates |
| ocean, ice | ice-glass     |
| desert     | sand          |
| forest     | moss          |
| gas        | gas-bands     |
| lava       | lava-crust    |
| crystal    | crystal       |

Hull plates repeat 3 times around the planet so they stay at the same scale as the buildings.

## Detail and light

- Bevel 0.006 on boxes and cylinders; parts thinner than that get plain geometry (a bevel smaller than a pixel only costs triangles).
- Rivets every 0.018 units, built as one instanced mesh for the whole planet.
- Light colour `#ffbf6b`; about 60 % of the windows are lit at night.
- Motion: gears turn at 0.12 turns per second, steam rises at 1.1 × tempo. Nothing moves while the planet is still.

## Form

The classic form (`CLASSIC_FORM`): smooth shading, families' own round sides, square windows, roofs and tops as in the recipe, rivets, bands, lumpy crowns, no outline. The hull is a smooth sphere of 128 segments. Other styles change these; see [form](form.md).

## Families

| Family    | Parameters                                                        |
| --------- | ----------------------------------------------------------------- |
| `house`   | floors 1–3, width, depth, roof gable/hip/dome, chimneys 0–2, wall |
| `tower`   | round/octagon, height, radius, top tank/dome/lookout, bands 2–4   |
| `pipe`    | end point, radius, lift, valve, gauge                             |
| `clock`   | tower/post, size, roman/dot face, visible gear, wall              |
| `lantern` | height, round/square cage, arms 0–2                               |
| `tree`    | height, bend, crown round/cone/cluster, crown size, planter       |

## Topic: clockwork

The hero clock tower stands at the front, facing the viewer. Around it: 5–7 houses and 2 towers in the front town, a smaller group on the back, 1–2 clock posts, 6–9 lanterns next to buildings, 10–15 trees, and 3–5 pipes between buildings that are close and have a clear path.
