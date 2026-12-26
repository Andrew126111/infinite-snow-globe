# Notes while building Hoi An
Idea: one town, drawn twice per frame. `space.era()` sets uniforms before each pass: 'now' or 'then'.
The mirror pass (water.ts) draws the scene from below into a half size picture; the water looks it up.
At midnight the mirror pass switches to 'then'. At rail t = SWAP the camera looks straight down; it jumps to
straight up, and main and mirror trade places. Sky of the mirror pass is flipped along the heading, so the jump is unseen.
Ground and river are hidden in the mirror pass. Calm mode: rail does not tilt, `power` dims and rises instead.

Written, never compiled or looked at: plan, shape, space, water, houses, ground, bridges.

NEXT STEP: run `npx tsc --noEmit` and fix those files. Then write, in this order:
1. index.ts with the world, both passes and the midnight clock; hook up types.ts, main.ts (before egypt), link.ts, ui.ts, browser.mjs
2. look at the impossible moment first
3. lanterns.ts (silk lanterns, floating candles), boats.ts, old.ts (people of about 1800, routes start behind doors),
   life.ts (stalls, lantern maker, bench with the way out, trees, bougainvillea, signs), air.ts (petals, sparks)
4. crowds, red umbrella (on the small bridge, in both times), greeting card, touch, audio, tests, CREDITS (ODbL), REFERENCE.md

Research (for REFERENCE.md): banks, canal, bridges from OpenStreetMap: canal about 10 m wide, river 28 to 55 m, An Hoi
bridge 50 m, covered bridge 18 m, about 3 m wide. Fireworks: only text reports of a low display, no photo seen, so none.
Dress: https://hoianheritage.net/en/specialised-exchanges/research-exchange/dress-practices-of-the-people-of-hoi-an-48.html
(five-panel buttoned tunic, trousers, pointed hats; indigo, brown). New Year:
https://danangfantasticity.com/news/hoi-an-bustles-on-new-years-eve
Photos on commons.wikimedia.org, File: 2024 Hội An - Japanese Covered Bridge (Chùa Cầu) after renovation - img 11.jpg,
Cau Nhat Ban.jpg (canal mouth, the view of the moment), Hoi An - HoiAn1441.jpg (river at night), HoiAnOldQuarter.jpg,
Boats with lanterns on the Thu Bon river IMG 3864.jpg, Bến Hội An.jpg,
A voyage to Cochinchina in the years 1792 and 1793 - Faifo.jpg (print: boats, wide hats).
