# Good morning

All seven milestones are built. There are two worlds, and the shot loops: desk → New York → Drowned city → back to the desk.

```bash
cd ~/Dev/infinite-snow-globe && npm run dev
```

Open the address it prints in Chrome. Click once for sound.

## Look at these three first
1. **The dive.** Grab the globe, shake it hard, then scroll. Halfway through, scroll back and watch the glass mend.
2. **The street folding** into the sky, in New York, in the last second before midnight. Then press `Space`.
3. **Make a globe** (first button, top right). Open the link and walk under your own words.

The whale is halfway through the Drowned city. Click it.

## What is not good enough yet
- **Speed:** New York with its crowd stays under 16.7 ms per frame in my measurements. Only your eyes on a real screen can confirm it.
- **Nobody has heard the sound.** Tests show it plays, doesn't clip and mutes. Whether it is beautiful is up to your ears.
- **No real phone was used,** only a phone-sized window on this Mac.
- **New York against the real thing:** compare it with the three photographs linked in `src/worlds/newyork/REFERENCE.md`. That file also lists what differs on purpose.
- The people in New York look good from a few metres away, but not close to their faces.
- During the crack, edges inside the glass look slightly jagged.
- "High" quality (200,000 flakes) is never picked automatically. Choose it in the settings.

## Test on a real screen
- [ ] Is the dive smooth, and does the slow motion feel right?
- [ ] Sound with headphones: too loud, too quiet, annoying?
- [ ] Shaking the globe: does it feel heavy?
- [ ] A real phone, for two minutes. Does it get hot?
- [ ] Safari and Firefox. Only Chrome was tested.

## Read these three files to understand it
1. [`src/core/portal.ts`](src/core/portal.ts): 58 lines, the whole trick.
2. [`src/globe/dive.ts`](src/globe/dive.ts): what happens when, on the way through the glass.
3. [`src/engine.ts`](src/engine.ts): start at `frame()`.

## Best next step
Go through the list above. After that: the next city. Kingston and Egypt are being built now.

The repository is private, and nothing was deployed. Details are in [`NIGHT_LOG.md`](NIGHT_LOG.md) and [`DECISIONS.md`](DECISIONS.md).
