# Decisions

- **New `infinite-snow-globe` folder**: `~/Dev` already holds other projects.
- **One WebGPURenderer, TSL shaders only**: the same shader code compiles to WGSL and GLSL, so WebGL2 is a real fallback and not a second codebase.
- **CC0 Poly Haven assets, optimised by a script**: real scanned brick, wood and snow look better than code-made ones. `scripts/fetch-assets.mjs` makes it repeatable.
- **System Chrome for Playwright** (`playwright-core`): no browser download, nothing written outside the project folder.
- **One street generator, two themes**: Snow city and the drowned city share buildings, lamps and cars. "The same streets, underwater" is the story, and it halves the code.
- **The whale is a CC0 bronze statue, reworked in code**: no free animated whale of good quality exists; cutting off the plinth, straightening the spine and bending it in the vertex shader gives a real one.
- **The bubble opens instead of shattering**: glass breaks, water skins do not. Same portal, inverted optics (air inside water).
- **A globe full of whirling snow hides loading**: the next world is built while you travel; if it is late, the blizzard in the globe just clears a little later. No loading screen.
- **Taps compare screen positions, no colliders**: the street bends in the vertex shader, so a physics ray would hit the wrong place.
- **All sound is synthesised**: no downloads, no licences, and the same breaking-glass buffer can play backwards when the globe mends. Every world plays the same four chords in D minor on its own instrument.
- **The giant hand is a distance field, not a model**: no free realistic hand fitted, and joints worked out on the CPU let the fingers really close around the glass. It is always slightly out of focus, as something that close to a lens would be.
- **The hand comes when you tap the sky or press Space**: dragging already means "look around".
- **Making a globe reloads the page**: a shared link must work from a fresh start anyway, so there is only one path to test.
- **Settings live in localStorage, globes only in the link**: no server, no accounts.
- **The desk appears before the city is loaded**: 1.5 s to the first picture instead of waiting for both worlds. Until then the globe is full of a blizzard, which looks intended.
- **High quality is never picked automatically**: a browser hides how much headroom a graphics chip has, and a stutter in the dive costs more than extra flakes add.
- **Sign lines let go 17 m ahead**: closer than that they have already left the top of the picture and nobody would see them crumble.
- **Calm mode replaces every blink with a slow fade** (lamp, car alarm, window, desk lamp), and also removes motion blur and impact shake.
