---
'@planedaro/kit': minor
---

Hand editing on `<planedaro-planet>` and in the workshop. The planet element gains an `editing` attribute (a tap no longer pokes, and every pointer step is first sent as a cancelable `edit-pointer` event, so a page can claim a gesture and stop the view turning), `rayAt(clientX, clientY)`, `redraw()` and an `overlay` group that follows the planet and never appears in PNG or GLB exports. The new `createEditGestures(host)` holds the selection ring, drag with slot magnet, turn and size handles, two-finger twist and pinch, and pipe or span joining that the lab editor used; the lab and the workshop's new **Edit** tab both use it. The workshop keeps hand edits when a card changes or Mix is pressed (Sample planet starts afresh), and every edit is one undoable step.
