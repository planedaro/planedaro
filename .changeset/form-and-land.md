---
'@planedaro/kit': minor
---

Form and land: a planet can have a body of another form (`PlanetRecipe.form`: `flat`, `egg`, `cube`,
`lumpy`) and real land (`PlanetRecipe.terrain`: `hills`, `mountains`, `canyons`, `terraces`, `craters`,
`volcano`, with a height and a sea). Houses stand on dry ground, roads bend round steep slopes, rivers
run from high ground to the sea, volcanoes glow and smoke, and clouds, accessories, creatures and the
galaxy follow the new body. `rollLand()` picks a land for a climate, `makeSurface()` gives the ground at
any place, the editor has `form` and `terrain` steps, and crossing takes both from the parents. The
workshop has a "Form and land" box and Mix rolls it. Both fields are left out when unused: older
planets keep their recipe, code and shape. The glow round a planet is now smooth instead of drawn in
small squares. · Biçim ve arazi: dağlar, kanyonlar, kraterler, yanardağ, deniz; yumurta, köşeli, basık
ve yumrulu gezegenler. Gezegenin çevresindeki parıltı artık kare kare değil.
