# Tokyo: where the work stands (temporary, delete when finished)

Done: all modules written and registered (types, main route after city, link, ui, browser.mjs, audio); types and lint pass.
Never looked at yet at the time of writing: check `git log` for later steps.

Next:
1. First screenshots: `locked.sh node scripts/shots.mjs tokyo:0 tokyo:0.135 tokyo:0.24 tokyo:0.3 tokyo:0.6 tokyo:0.78 tokyo:0.86 tokyo:0.98`; fix what is broken.
2. tests/tokyo.test.ts (dragon: crease order, constant length, no jumps, clearances; street order).
3. Dragon frame sequence (the engine must run on, not frozen), poster blank, likeness, fullness.
4. Touch, card (`--card="Mia|words|tokyo"`), `--gl`, `--phone`, calm mode.
5. `node scripts/perf.mjs` (15 ms on the route, 20 ms in dives), 350 draws, 2 M triangles.
6. REFERENCE.md (links, facts: measured / estimated / unknown / invented). Main hall height is an estimate. Shop names were searched on the web without a match.
7. `npm run check`, delete this file, report.
