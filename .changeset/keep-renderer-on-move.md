---
'@planedaro/kit': patch
---

Moving a `<planedaro-planet>` to another place on the page keeps its planet, stage and renderer. It
used to start a new renderer and compile every shader again, which froze a page without a graphics
card for seconds. In the workshop, the link in the address now holds an edit at once.
