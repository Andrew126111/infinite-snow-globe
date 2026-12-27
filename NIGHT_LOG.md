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
- Fixed: the first dive stalled for 80 ms just before the glass broke, on every ride. Two lamps in New York's apartment were in a group that is hidden from far away. When it appeared, the scene had three lights instead of one, and Three rebuilt every shader in the city in one frame. Lights now always hang in the scene itself, and the screen's shaders and all shadows are prepared while loading.
- Fixed: building the next world had steps of up to 200 ms in one go. They are cut into slices now, with exactly the same result. A real ride from the desk into New York (14 s, sharp laptop screen) went from 8 late frames, the worst 80 ms, to 1 of about 35 ms, where the sea starts loading.
- The dive out of New York drew the street behind you, its crowds and all its shadows. Old and new measured in turns, one frame at a time: 24.4 to 14.2 ms before the first crack, 26.5 to 18.6 ms at the impact, 16.7 to 14.1 ms inside. The first dive went from 29.1 to 26.3 ms at its impact, and is now the heaviest one.
- The first dive, old and new in turns, one frame at a time: 21.0 to 17.0 ms while the glass cracks, 21.0 to 18.1 ms at the impact, 18.7 to 18.1 ms after it. With frames overlapping, as when you really scroll, 15.8 to 14.2 ms at the impact. The New York walk gained about 1 ms. What is left is spread over the whole city, with no single heavy part.

## What's next
A real-screen check (list in `MORNING.md`), then the next cities. Nothing is known to be broken.
