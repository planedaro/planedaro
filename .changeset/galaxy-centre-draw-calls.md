---
'@planedaro/kit': patch
---

Galaxy centre: repeated pieces are now merged or instanced, so the worst core × crown × surround draws in 11 calls instead of 65 (the 100-planet overview with the busiest centre: 71 → 13 calls, under its budget of 50). The picture is unchanged: same pieces, places, sizes, colours and blending (checked for every combination). Every combination is now tested to stay at or under 12 calls.
