# Families

A family is a kind of object (house, desk, bridge…) that the planet builder can make from a few numbers. Since K6c all catalogue families can be built (36, plus `tools` in K6d: 37, plus 8 creatures and the fish bowl in K7: 46). Each family has:

- **parameters** (below): the recipe stores only these; the shape comes from code, so a recipe stays small.
- a **footprint**: the radius of ground the object covers. Every part, rivets and lights included, stays inside it (`planet.test.ts`), so objects never grow into each other.
- a **triangle bound** (`FamilySpec.cost`): an upper limit measured over every style and many random parameter sets, with 3 % headroom. The mixer and the editor plan the planet's triangle budget with it.
- **outward faces** and a **look in all 8 styles** (`styles.test.ts`).

**Kinds.** _Standing_ objects stand on the ground. _Small_ objects (lamp, book, mug, teapot, flower, pot, crate, tools) can also sit in a slot of another object. _Connectors_ (pipe, fence, bridge) join two standing objects: the editor's `link` op takes `family` (default `pipe`), and each connector keeps its own width clear of other objects (`FamilySpec.spanWidth`).

**Slots.** A desk has a `top`, a chair a `seat`, a shelf one slot per board (`level-1`…), a house its sills and a crate its lid. Since K6d the sills that are slots are deep window boxes (things up to footprint 0.016, a pot's foot stays on the stone, nothing reaches into the window), and a workbench keeps the end with its vice free. A slot has a capacity and a largest footprint; `families-k6c.test.ts` checks that every seat lies on the real surface and that anything that fits a shelf level by footprint also fits under the board above.

**What fits a slot (after K9).** Reach alone is not enough: a book's corner can stand on air at the front edge of a sill, a crate turned on a crate of the same size sticks out at its corners, and a lamp grown big enough goes through the board above. One rule, `fitsSlot(spec, params, scale, slot)`, now decides, and the mixer, the editor and the validator all ask it:

- the object's **reach** (`footprint`) is at most the slot's `maxFootprint`;
- its **foot** (`FamilySpec.base`, the part that rests on the furniture, turned any way) stays within the slot's `seat`, the least distance from the seat point to the edge;
- its **height** (`FamilySpec.height`) stays under the slot's `maxHeight` (a shelf board above);
- next to a **rail** (a chair's back and arms), anything taller than the rail keeps its whole reach inside it;
- a **long foot** (`FamilySpec.baseAcross`, a cat) on a **narrow seat** (`SlotSpec.seatSide`, a window sill) may fit turned along it where its round foot does not. The rule then checks the foot as a box at the turn it really has, so the editor refuses to turn a cat on a sill across it, and the mixer turns a cat it puts on a sill along it.

`slot-fit.test.ts` proves it on built geometry: every small family's foot and top stay within `base()` and `height()`, and for every slot of every furniture family, every small family at its extremes, turned three ways, at the largest size the editor lets in, stands on the seat, has furniture under every point of its foot (and of the whole circle its foot may cover, or of its foot box at its turn), and meets nothing of the furniture within its reach.

**Show.** Every standing object can `jump`, `spin`, `flash` and `wobble` in the poke show; the column below lists its own extra pose. Connectors do not move.

**Main colour.** Changing an object's main colour or material repaints this material role.

| Family     | Kind      | Parameters                                                                                              | Slots             | Own show pose | Main colour |
| ---------- | --------- | ------------------------------------------------------------------------------------------------------- | ----------------- | ------------- | ----------- |
| house      | standing  | floors 1–3; width 0.14–0.22; depth 0.12–0.17; roof (gable/hip/dome); chimneys 0–2; wall (brick/plaster) | sill-back         | puff          | wall        |
| tower      | standing  | shape (round/octagon); height 0.2–0.34; radius 0.04–0.06; top (tank/dome/lookout); bands 2–4            | –                 | beacon        | metal       |
| pipe       | connector | radius 0.007–0.013; lift 0.025–0.05; valve (yes/no); gauge (yes/no)                                     | –                 | –             | metal       |
| clock      | standing  | kind (tower/post); size 0.85–1.15; face (roman/dots); gear (yes/no); wall (brick/plaster)               | –                 | chime         | wall        |
| lantern    | standing  | height 0.1–0.16; cage (round/square); arms 0–2                                                          | –                 | blink         | trim        |
| tree       | standing  | height 0.08–0.15; bend 0–1; crown (round/cone/cluster); crownSize 0.8–1.2; planter (yes/no)             | –                 | shake         | foliage     |
| crate      | small     | size 0.022–0.032; tall 0.8–1.15; banded (yes/no)                                                        | top               | –             | wood        |
| pot        | small     | size 0.009–0.014; plant (round/tall/flower)                                                             | –                 | –             | stone       |
| bridge     | connector | width 0.016–0.026; arch 0.012–0.035; rail (posts/solid)                                                 | –                 | –             | wood        |
| fence      | connector | kind (picket/rail/wire); height 0.018–0.03                                                              | –                 | –             | wood        |
| pole       | standing  | kind (telegraph/weather/banner); height 0.12–0.2                                                        | –                 | blink         | wood        |
| tent       | standing  | kind (peak/dome/stall); size 0.04–0.065; flag (yes/no)                                                  | –                 | puff          | roof        |
| greenhouse | standing  | width 0.08–0.13; length 0.1–0.16; roof (gable/arch)                                                     | –                 | blink         | metal       |
| windmill   | standing  | height 0.12–0.2; sail 0.05–0.08; sails 4–6; body (stone/wood)                                           | –                 | shake         | wall        |
| bush       | standing  | size 0.03–0.055; shape (round/wide/hedge); berries (yes/no)                                             | –                 | shake         | foliage     |
| flower     | small     | size 0.8–1.15; kind (daisy/tulip/sunflower); stems 1–3                                                  | –                 | shake         | foliage     |
| rock       | standing  | size 0.02–0.05; flat 0.5–1; count 1–3; moss (yes/no)                                                    | –                 | shake         | stone       |
| desk       | standing  | width 0.06–0.1; depth 0.035–0.05; kind (table/desk/workbench)                                           | top               | puff          | wood        |
| chair      | standing  | kind (plain/arm/stool); size 0.9–1.15                                                                   | seat              | puff          | wood        |
| shelf      | standing  | width 0.05–0.09; levels 2–4; back (yes/no)                                                              | level-1 … level-n | shake         | wood        |
| lamp       | small     | kind (desk/candle/oil); size 0.85–1.15                                                                  | –                 | blink         | trim        |
| book       | small     | size 0.85–1.15; stack 1–4                                                                               | –                 | chime         | wallAlt     |
| mug        | small     | size 0.0035–0.005; kind (mug/cup); steam (yes/no)                                                       | –                 | chime         | wallAlt     |
| teapot     | small     | size 0.0055–0.0078; kind (round/tall); steam (yes/no)                                                   | –                 | puff          | metal       |
| sign       | standing  | kind (board/arrows/hanging); height 0.04–0.07; light (yes/no)                                           | –                 | chime         | wood        |
| flag       | standing  | height 0.1–0.16; cloth 0.03–0.045; kind (banner/pennant/swallowtail)                                    | –                 | shake         | roof        |
| antenna    | standing  | kind (mast/dish/both); height 0.14–0.24; dish 0.022–0.034                                               | –                 | beacon        | metal       |
| stairs     | standing  | kind (straight/spiral); height 0.04–0.08; rail (yes/no)                                                 | –                 | puff          | stone       |
| wagon      | standing  | kind (cart/rail/caravan); length 0.04–0.065                                                             | –                 | puff          | wood        |
| balloon    | standing  | size 0.03–0.045; float 0.06–0.11                                                                        | –                 | shake         | roof        |
| birdhouse  | standing  | height 0.04–0.07; roof (gable/round); perch (yes/no)                                                    | –                 | chime         | wood        |
| telescope  | standing  | kind (refractor/reflector); size 0.8–1.3; tilt 0.35–0.9                                                 | –                 | beacon        | metal       |
| boat       | standing  | kind (rowboat/sailboat/steamer); length 0.06–0.11                                                       | –                 | puff          | wood        |
| forge      | standing  | width 0.06–0.09; chimney 0.05–0.09; bellows (yes/no)                                                    | –                 | puff          | stone       |
| gramophone | standing  | size 0.8–1.4; horn (flare/tulip); case (box/cabinet)                                                    | –                 | chime         | trim        |
| mailbox    | standing  | kind (pillar/post); size 0.85–1.2                                                                       | –                 | chime         | metal       |
| tools      | small     | kind (hammer/tongs/saw); size 0.9–1.15                                                                  | –                 | chime         | metal       |
| cat        | creature  | size 0.9–1.05; coat (ginger/grey/black/cream); tail (up/curl)                                           | –                 | –             | –           |
| dog        | creature  | size 0.9–1.15; coat (brown/cream/black/grey); ears (floppy/pointed)                                     | –                 | –             | –           |
| fox        | creature  | size 0.9–1.1                                                                                            | –                 | –             | –           |
| robot      | creature  | size 0.9–1.15; head (box/dome)                                                                          | –                 | –             | –           |
| snail      | creature  | size 0.9–1.1                                                                                            | –                 | –             | –           |
| owl        | creature  | size 0.9–1.1                                                                                            | –                 | –             | –           |
| bird       | creature  | count 3–5 (one flock); plumage (blue/red/yellow/green)                                                  | –                 | –             | –           |
| fish       | creature  | count 3–6 (one school); scale (gold/silver)                                                             | –                 | –             | –           |
| bowl       | small     | size 0.9–1.1 (a fish bowl with a goldfish; spins it with the `spin` motion)                             | –                 | –             | –           |

**Creatures (K7).** Creatures keep their own natural colours and are made of the style's figurine material (see `docs/living.md`). Cat, snail and owl are small: they may sit in a slot (a cat on a sill or a desk). Creatures take no show cues: they walk on their own, hop when tapped and cheer at the finale.

## Adding a family

1. A `FamilySpec` in `packages/kit/src/mixer/families.ts` (or `registerFamilySpec` from a plugin): parameters, `footprint`, `cost`, optional `slots`, `small`, `span` and `spanWidth`. A small family also gives `base` (reach of its foot) and `height`: without a height it never fits a slot with a board above or a rail.
2. A builder in `packages/kit/src/families/`: local space, y up, front +z; ask the context for material roles, never for a colour. Use `spun` for turned shapes (profile top to bottom), leave out faces nobody can see.
3. Register both, add the id to the catalogue (append only), add names to both locales, and give it a budget line in `planet.test.ts`.
4. Measure: run the family over every style and many parameter sets; set the footprint to the largest reach and the cost to the largest triangle count plus 3 % (and for a small family the foot and the height, also plus 3 %).
