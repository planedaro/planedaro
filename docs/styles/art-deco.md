# Style: art-deco

Added in milestone K6b. Stepped silhouettes, white marble and black lacquer, gold leaf trim. Vertical fins on house fronts, spires, tall windows and clipped topiary.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter                    | Used for             |
| --------- | -------------------------- | -------------------- |
| `wall`    | marble                     | house walls          |
| `wallAlt` | lacquer                    | panels               |
| `roof`    | lacquer                    | stepped roofs        |
| `metal`   | gold-leaf (follows accent) | tanks, spires, pipes |
| `trim`    | gold-leaf (follows accent) | fins, bands, frames  |
| `wood`    | lacquer                    | doors                |
| `foliage` | moss                       | topiary              |
| `stone`   | marble                     | bases                |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter |
| ------- | ------------ |
| stone   | marble       |
| ocean   | ice-glass    |
| ice     | marble       |
| desert  | sand         |
| forest  | moss         |
| gas     | gas-bands    |
| lava    | lava-crust   |
| crystal | crystal      |

Hull plates repeat 2 times around the planet.

## Form

- Windows are tall.
- Roofs: gable and hip become three stepped blocks; domes stay.
- Tower tops: tank and lookout become stepped, dome becomes a spire.
- Fins: thin trim strips at the window boundaries on house fronts.
- No rivets. Tree crowns are topiary (spheres and cones). Bevel 0.002.

## Light

Light colour `#ffe6b8`, 70 % of windows lit.
