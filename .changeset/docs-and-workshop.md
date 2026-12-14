---
'@planedaro/kit': patch
---

Documentation (K10): every public name in every entry now has a JSDoc comment, and an API reference is generated from them (`scripts/api-docs.mjs`; `pnpm check:docs` fails when a name has none). A documentation site (`apps/docs`, English and Turkish) has guides for the planet and galaxy elements, birth cards, export and import, using the kit in your own three.js scene, and the new `<planedaro-workshop>` element (`apps/workshop`), with a live playground.
