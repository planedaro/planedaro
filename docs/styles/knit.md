# Style: knit

Added in milestone K6b. Wool and felt. Soft, padded edges, round buttonhole windows, wool knots instead of rivets, pompom trees.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter               | Used for      |
| --------- | --------------------- | ------------- |
| `wall`    | knit                  | house walls   |
| `wallAlt` | felt                  | panels        |
| `roof`    | knit (follows accent) | roofs         |
| `metal`   | felt                  | tanks, pipes  |
| `trim`    | felt (follows accent) | bands, frames |
| `wood`    | felt                  | doors         |
| `foliage` | knit                  | pompom crowns |
| `stone`   | felt                  | bases         |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter |
| ------- | ------------ |
| stone   | felt         |
| ocean   | knit         |
| ice     | felt         |
| desert  | felt         |
| forest  | knit         |
| gas     | knit         |
| lava    | felt         |
| crystal | knit         |

Hull plates repeat 3 times around the planet.

## Form

- Bevel 0.01 (padded edges).
- Windows are round.
- Studs are wool knots every 0.024 units instead of rivets.
- Tree crowns are pompoms (smooth balls).

## Light

Light colour `#ffcf8a`, 60 % of windows lit.
