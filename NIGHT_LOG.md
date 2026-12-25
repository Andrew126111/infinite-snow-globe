# Night log

## Plan
The whole site is one camera moving along one track. Worlds are nested coordinate systems; the glass of a globe is a portal between two of them.
1. Setup  2. Desk and globe  3. Dive v1  4. Snow city  5. Drowned city + whale  6. Sound, shake, hand  7. Globe maker. Then polish.

How the shot stays continuous: the world inside a globe is drawn every frame by a second camera that is the main camera transformed
into that world's metres. The glass refracts that picture. At the moment the camera crosses the glass, the inner world becomes the
main one. Both pictures are identical at that instant, so nothing cuts.

## Biggest technical risks
1. **Crossing the glass without a visible pop**: same picture, fog, exposure and motion blur on both sides of the swap.
2. **WebGPU + TSL surprises**, and keeping the WebGL2 fallback working with the same shader code.
3. **Two scenes per frame** on a normal laptop: draw calls, triangles and fill rate.
4. **Realism of code-made buildings**: they must not look like boxes. Plan: real wall textures, real window depth, rooms behind the glass.
5. **Hitches** when the next world is built while the camera is moving.
6. **A headless browser is not a real screen**: motion feel and frame rate need a human check.

## Status
- [x] **1 Setup**: build, types, lint, unit tests, screenshot + visitor-test scripts, CI, private repo.
- [x] **2 Desk and globe**: pickup, weight, shake, liquid snow, refraction. Visitor test passes on WebGPU and WebGL2.
- [x] **3 Dive**: cracks, slow-motion shards that refract and reflect, reversible. Four rounds of looking and fixing.
- [x] **4 Snow city**: folding street, murals, lamp / car / window / vent / tram react to touch, exit through the apartment window.
- [x] **5 Drowned city**: same generator, flooded. Whale, shoal, kelp, moonbeams, caustics. Exit through a bubble back to the desk, so the loop closes.
- [x] **6 Sound, shake strength, giant hand**: all sound synthesised; a hard shake becomes a blizzard inside; tap the sky or press Space and your own giant hand shakes the world.
- [x] **7 Make your own globe**: name on the brass plate, message in bulb letters over the street that crumble into snow, everything in the link.
- [x] **New York**: tower with a countdown, a ball, skyline, confetti, a frozen last second, midnight, a furnished apartment.
- [x] **New York, full**: crowd, fireworks, taxis, food carts, lit shops, people on fire escapes, police, a stage, paper on the road.
- [x] **New York, matched to photographs**: Times Square's tower front, about 40 screens with invented adverts, high-rises, bus, steam pipes; compared from three viewpoints.
- [x] **Polish**: first picture 1.5 s, lit skylights and clean roofs in the fold, sharper phones, softer dissolve in the dive, calm mode without blinking, README and MORNING.md.

## Notes
- Visitor test (`npm run e2e`) passes on WebGPU, WebGL2 (`-- --gl`) and phone size (`-- --phone`).
- About 330-420 draw calls and 2-2.4 M triangles in the streets, two worlds in memory at most.
- Found and fixed: every lap leaked 50 textures and one globe. Models are now loaded once per world and freed with it; the visitor test goes round twice and compares.
- Nobody has LISTENED to the sound yet. Tests only prove it plays, does not clip and mutes.
- Load times are measured on the production build with `npm run load`. The dev server sends 25 MB of unminified code and says nothing about real visits.
- Low, medium and high all run without console errors. At real laptop sharpness the impact took 95 ms per frame; it is 19.5 ms now (`npm run perf`), or 15.7 ms with overlapping frames as in a browser. New York with everything in it takes 11.5-14.7 ms that way.
- Riding the first dive for real shows 60 fps with two or three single stalls of 50-100 ms, at the same places before and after the screens were added. In New York itself some rides were smooth and some had 50 ms frames while the next world loads. Not solved.

## What's next
A real-screen check (list in `MORNING.md`), then the next cities. Nothing is known to be broken.
