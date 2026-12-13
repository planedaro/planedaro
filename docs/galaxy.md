# Galaxy (K9)

A galaxy is a centre and planets on orbits around it. Like a planet, it is one small recipe
(`GalaxyRecipe` in `@planedaro/kit/core`), validated, shared as a `g1.…` code, a `.galaxy.json` or
a galaxy card PNG, and drawn the same way everywhere.

```ts
import { mixGalaxy } from '@planedaro/kit/core';
import { createGalaxyView } from '@planedaro/kit/galaxy';

const galaxy = mixGalaxy({ seed: 2024, planets: myRecipes });
const view = await createGalaxyView(container, galaxy, { onFocus: (i) => console.log(i) });
```

## The recipe

- **Centre**: a core (`GALAXY_CORES`: a sun, a binary, a pulsar, a black hole, a lantern star, …), a crown around it
  (`flare`, `beams`, `halo-ring`, `plasma`, `petals`) and a surround (`dust-belt`, `comet-shower`,
  `trinkets`, `asteroids`, `aurora`). The centre has its own poke show.
- **Orbits**: each planet has a distance (3 to 90), a tilt (at most 0.08 of a turn, so orbits
  never stand on edge), a start angle and a direction. With `speed: 'kepler'` farther planets are slower (a year
  grows with distance^1.5); with `free` each orbit keeps its own speed.
- **Dust**: `spiral`, `elliptic`, `irregular` or none.

Positions come from time alone (`orbitPosition(g, orbit, t)`, exact maths only): any moment of
the galaxy can be shown directly, and every browser shows the same moment the same way.
`GALAXY_LIMITS` caps the planets (128), the orbit radii, the tilt and the free speeds.

## Rings and moons (planets)

Since K9 a planet recipe may also have up to three **rings** (`RING_STYLES`: flat, lined, grainy,
dust) and up to four **moons** (`MOON_KINDS`: rock, ice, lava, crystal). They turn with the
planet's clock, count against the triangle budget, and come out in pictures, GLBs and cards.
`mixPlanet` takes `rings` (0–3) and `moons` (0–4); each is drawn from its own sub-seed, so asking
for one more moon changes nothing else, and leaving them out mixes exactly as before K9.

## The view

`createGalaxyView(container, galaxy, opts)` draws a galaxy that stays fast with a hundred planets
by showing each planet only as detailed as its size on screen needs:

| Level   | When (planet's size on screen) | What is drawn                                      |
| ------- | ------------------------------ | -------------------------------------------------- |
| `far`   | under 12 px                    | one dot in a single instanced draw for all planets |
| `mid`   | 12–72 px                       | the painted hull only (128 px texture), no objects |
| `near`  | over 72 px                     | the whole planet at low detail                     |
| `focus` | the planet you flew to         | the whole planet at medium detail, with its show   |

Levels change with hysteresis (a planet moves up at the threshold and back down only at three
quarters of it), so a planet near the edge does not flicker between two. At most three planets are
drawn whole at once (`near`), which keeps a close fly-by under about 120 draw calls per planet.
Built planets and painted hulls are kept in small caches (6 and 64) and freed least-recently-used
first; `await releaseCaches()` frees everything not on screen, a planet still being built included
(the promise resolves once it has let go).

**Only when something changes.** The view renders on demand: while the clock is paused and the
camera is still, it draws nothing at all, and it stops when the page is hidden or the element is
off screen. Dust, glows and the star shell are sprites drawn with instanced attributes (WebGPU
draws `Points` one pixel wide, so they cannot be used for soft dots).

**Measured** (lab, 100 planets, WebGL 2 without a GPU): overview about 20 draw calls and 1–2 ms
of script per frame (13.5 ms at 20× CPU slowdown); a close fly-by about 81 draw calls; flying
through ten planets twice holds the same GPU memory both times (the e2e test checks this).

`view.stats()` reports draw calls, triangles, planets per level, cache use, frame time and GPU
memory, for a site's own diagnostics.
