# Hoi An: what is left

All code is written and `npm run check` passes. **Nothing has been drawn by a graphics chip yet**: every such run waits for the charger.

1. `locked.sh npm run shots -- hoian:0.03 hoian:0.12 hoian:0.2 hoian:0.32 hoian:0.44 hoian:0.55 hoian:0.648 hoian:0.652 hoian:0.75 hoian:0.85 hoian:0.96`. First question: does the town compile, and are 0.648 and 0.652 the same picture?
2. Uniforms of the two passes (`space.era`) must differ between `river.draw` and the engine's own drawing in one frame.
3. Then fullness, light, wet stone, water; a sequence 0.47 to 0.76; calm mode, --phone, --gl, a card, touch.
4. perf with egypt:0.36 in the same run. Triangles are about 0.7 M for one drawing without crowds, so two drawings are close to the limit of 2 M: thin out the lanterns and houses of the mirror drawing if needed.
5. Build steps over 8 ms in the browser; sizes on the bench: globe, lantern, POSTCARD.
6. Delete this file, report.

Composition was checked with a small drawing program without a graphics chip (scratchpad `hoian/tools/draw.test.ts`, copy to `tests/tmp/`).
