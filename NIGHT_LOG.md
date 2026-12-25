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
