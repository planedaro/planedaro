# Style: ink

Added in milestone K6b. A pen drawing come to life. Cream paper, black ink outlines around every part, hatching in the textures, very few colours and one accent: the trim follows the planet's accent strongly. Boxes stay sharp and there are no rivets, because the outline does the work.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter                               | Used for                 |
| --------- | ------------------------------------- | ------------------------ |
| `wall`    | ink-paper                             | house walls, clock tower |
| `wallAlt` | ink-hatch                             | panels, plaster houses   |
| `roof`    | ink-hatch                             | roofs                    |
| `metal`   | ink-hatch                             | tanks, domes, pipes      |
| `trim`    | ink-paper (dark, follows accent 0.55) | bands, frames, lanterns  |
| `wood`    | ink-hatch                             | doors, shutters          |
| `foliage` | ink-hatch                             | tree crowns              |
| `stone`   | ink-paper                             | bases, planters          |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter |
| ------- | ------------ |
| stone   | ink-hatch    |
| ocean   | ink-paper    |
| ice     | ink-paper    |
| desert  | ink-hatch    |
| forest  | ink-hatch    |
| gas     | ink-paper    |
| lava    | ink-hatch    |
| crystal | ink-paper    |

Hull plates repeat 2 times around the planet.

## Form

- Outline: a back-facing shell 0.0035 units thick in `#1b1712` around each part (inverted hull). Shells are added largest part first, only while the family's triangle bound has room, and pulled in at the sides so they never leave the footprint. Parts smaller than 0.012 get none.
- Round parts use 12 sides; no bevel (0), detail 0.3.
- No rivets.

## Light

Light colour `#ffd27a`, 50 % of windows lit at night.
