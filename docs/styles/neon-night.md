# Style: neon-night

Added in milestone K6b. Dark matte bodies, glowing tubes along every band and roof edge, wet asphalt underfoot. Its true look is at night (best with the night-lamp mood); the tubes glow by day too.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter                         | Used for                  |
| --------- | ------------------------------- | ------------------------- |
| `wall`    | plaster (dark)                  | house walls               |
| `wallAlt` | brick (dark)                    | panels                    |
| `roof`    | wet-asphalt                     | roofs                     |
| `metal`   | wet-asphalt                     | tanks, pipes              |
| `trim`    | neon-tube (follows accent 0.75) | bands, roof edges, frames |
| `wood`    | wet-asphalt                     | doors                     |
| `foliage` | moss (dark)                     | crowns                    |
| `stone`   | wet-asphalt                     | bases                     |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter |
| ------- | ------------ |
| stone   | wet-asphalt  |
| ocean   | ice-glass    |
| ice     | ice-glass    |
| desert  | wet-asphalt  |
| forest  | moss         |
| gas     | gas-bands    |
| lava    | lava-crust   |
| crystal | crystal      |

Hull plates repeat 3 times around the planet.

## Form

- Shapes as steam-copper, without rivets.
- Window glass glows 0.5 by day, 3 at night.

## Light

Light colour `#7df0ff`, 75 % of windows lit.
