# Style: stone-clay

Added in milestone K6b. Hand-shaped adobe and fired terracotta with glazed roofs. Soft, generous edges and arched windows, but measured proportions, not toy-like.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter                     | Used for            |
| --------- | --------------------------- | ------------------- |
| `wall`    | adobe                       | house walls         |
| `wallAlt` | terracotta                  | panels              |
| `roof`    | glaze (follows accent)      | barrel roofs, domes |
| `metal`   | glaze                       | tanks, pipes        |
| `trim`    | terracotta (follows accent) | frames              |
| `wood`    | wood                        | doors, shutters     |
| `foliage` | moss                        | crowns              |
| `stone`   | adobe                       | bases               |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter |
| ------- | ------------ |
| stone   | adobe        |
| ocean   | ice-glass    |
| ice     | ice-glass    |
| desert  | sand         |
| forest  | moss         |
| gas     | gas-bands    |
| lava    | lava-crust   |
| crystal | crystal      |

Hull plates repeat 2 times around the planet.

## Form

- Bevel 0.009 (soft edges).
- Windows are arched.
- Roofs: gable becomes a barrel vault; hip and dome stay.
- No rivets, no bands.

## Light

Light colour `#ffc47a`, 60 % of windows lit.
