---
'@planedaro/kit': patch
---

`<planedaro-planet>`: `built` is now null until the planet of the current recipe has sent `ready`, as documented; before, it was set a moment earlier, while shaders were still compiling, and kept the old planet during a rebuild.
