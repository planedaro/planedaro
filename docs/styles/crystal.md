# Style: crystal

Added in milestone K6b. Cut, faceted shapes with a cold inner light. Hexagonal prisms, spires, shard crowns, and frosted glass that glows a little even by day.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter       | Used for                |
| --------- | ------------- | ----------------------- |
| `wall`    | frosted-glass | house walls (glows)     |
| `wallAlt` | crystal       | panels (follows accent) |
| `roof`    | crystal       | spires                  |
| `metal`   | crystal       | towers, pipes           |
| `trim`    | frosted-glass | frames                  |
| `wood`    | frosted-glass | doors                   |
| `foliage` | crystal       | shard crowns            |
| `stone`   | frosted-glass | bases                   |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter  |
| ------- | ------------- |
| stone   | crystal       |
| ocean   | ice-glass     |
| ice     | ice-glass     |
| desert  | frosted-glass |
| forest  | crystal       |
| gas     | gas-bands     |
| lava    | lava-crust    |
| crystal | crystal       |

Hull plates repeat 2 times around the planet.

## Form

- Flat shading on every part and on the hull (40 segments).
- Round parts use 6 sides (hexagonal prisms).
- Windows are narrow slits; window glass glows 0.6 by day, 2.8 at night.
- Roofs: gable and hip become spires, dome becomes a faceted dome. Every tower top is a spire.
- No rivets, no bands. Tree crowns are six-sided shards.

## Light

Light colour `#9fe6ff`, 80 % of windows lit.
