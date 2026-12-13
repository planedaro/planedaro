---
'@planedaro/kit': minor
---

More families (K6c): 28 new object families, so all 36 catalogue families can be built: bridge, fence, pole, tent, greenhouse, windmill, bush, flower, rock, desk, chair, shelf, lamp, book, mug, teapot, sign, flag, antenna, stairs, wagon, balloon, birdhouse and five new hero families (telescope, boat, forge, gramophone, mailbox; appended to the catalogue). Each has a parameter schema, a tested footprint and triangle bound, outward faces and a look in all eight styles. Desks, chairs and shelves have slots that small things (lamp, book, mug, teapot, flower) stand on. Fences and bridges are connectors like the pipe: the editor's `link` op takes an optional `family` (default `pipe`), and each connector keeps its own width clear (`FamilySpec.spanWidth`, `connectorWidth()`). New families face-down ground triangles are dropped (`dropGroundFaces`). Existing families and recipes build exactly as before.
