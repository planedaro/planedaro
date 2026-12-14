# Style: origami

Added in milestone K6b. Folded paper. Flat facets everywhere, the planet too, crisp creases, no bevels and no rivets. Paper cones replace domes; trees carry folded crowns.

Families are the same for every style (see [steam-copper](steam-copper.md#families)); a style changes their materials and, through its **form**, their shapes (see [form](form.md)).

## Materials

| Role      | Painter      | Used for                       |
| --------- | ------------ | ------------------------------ |
| `wall`    | folded-paper | house walls                    |
| `wallAlt` | folded-paper | panels (follows accent)        |
| `roof`    | folded-paper | roofs, cones                   |
| `metal`   | folded-paper | tanks, pipes                   |
| `trim`    | folded-paper | bands, frames (follows accent) |
| `wood`    | folded-paper | doors                          |
| `foliage` | folded-paper | crowns                         |
| `stone`   | folded-paper | bases                          |

See the spec in `packages/kit/src/mixer/styles.ts` for exact colours and how far each role follows the palette.

## Hull by climate

| Climate | Hull painter |
| ------- | ------------ |
| stone   | folded-paper |
| ocean   | folded-paper |
| ice     | folded-paper |
| desert  | folded-paper |
| forest  | folded-paper |
| gas     | folded-paper |
| lava    | folded-paper |
| crystal | folded-paper |

Hull plates repeat 1 times around the planet.

## Form

- Flat shading on every part and on the hull (20 segments).
- Round parts use 8 sides.
- Roofs: dome becomes a spire. Tower tops: tank and dome become spires; lookouts stay.
- No rivets, no bands. Tree crowns are faceted (icosahedra and six-sided cones).

## Light

Light colour `#ffe0a3`, 50 % of windows lit.
