---
'@planedaro/kit': minor
---

Content packs and the slot table (K13). A pack brings object families, styles, topics and their names in
one piece: `registerPack()` loads it now, `offerPack()` when a share code, a file or a galaxy names it.
A recipe has a `packs` field only when the planet uses something from a pack; planets of built-in things
keep their recipe and code. A recipe can name a pack but never where it comes from, and a planet still opens
without a missing pack. `slotTable()`, `familiesForSlot()`, `fitInSlot()` and `familiesOn()` say what fits on
what, worked out from the families themselves, and the editor's new `put` step places an object straight into a
slot. · İçerik paketleri ve "neyin üstüne ne konur" tablosu.
