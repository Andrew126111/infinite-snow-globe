# Good morning

Everything planned is built. There are eight places, and the shot loops: desk → New York → Tokyo → Kingston → Rio → Chongqing → Hội An → Giza → Home → back to the desk.

```bash
cd ~/Dev/infinite-snow-globe && npm run dev
```

Open the address it prints in Chrome. Click once for sound.

## Look at these five first
1. **The dive.** Grab the globe, shake it hard, then scroll. Halfway through, scroll back and watch the glass mend.
2. **The street folding** into the sky, in New York, in the last second before midnight. Then press `Space`.
3. **Make a globe** (first button, top right). Open the link and walk under your own words.
4. **The story.** Press "Tell me the story" on the desk and lean back.
5. **The postcards.** One stands beside every globe. Pick it up and read it.

The name of the place, top left, opens a list of all places, so you can jump to one. The drowned city with the whale is no longer on the way. Only globes that were shared with it still open it.

## What is not good enough yet
- **Speed:** on this Mac, one frame of a dive takes 9 to 19 ms when each is finished before the next starts. 60 fps allows 16.7 ms. The dive from Tokyo to Kingston is the heaviest. Two dives scrolled at normal speed ran at 60 fps, with 4 and 1 late frames out of about 840 each. Only your eyes on a real screen can confirm it.
- **The story has no voice yet,** only captions and small bells. It should be a real person: run `npm run dev`, open http://localhost:5173/record.html and read it in. [`docs/STORY.md`](docs/STORY.md) explains how.
- **Nobody has heard the sound.** Tests show it plays, doesn't clip and mutes. Whether it is beautiful is up to your ears.
- **No real phone was used,** only a phone-sized window on this Mac.
- **New York against the real thing:** compare it with the five photographs linked in `src/worlds/newyork/REFERENCE.md`. That file also lists what differs on purpose.
- The people in New York look good from a few metres away, but not close to their faces.
- The people in Hội An look flatter than the other crowds.
- No native speaker has checked how the greetings on the postcards are written out for English readers.
- During the crack, edges inside the glass look slightly jagged.
- The highest quality (200,000 flakes) is never picked automatically. Choose "Full" in the settings.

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
Go through the list above. After that, put the site online:

1. Make the repository public. On a free GitHub plan, Pages needs that.
2. On GitHub, open Settings → Pages and choose "GitHub Actions" as the source.
3. In the Actions tab, run "Deploy to GitHub Pages". It has never been run yet.

The repository is private, and nothing was deployed. Details are in [`NIGHT_LOG.md`](NIGHT_LOG.md) and [`DECISIONS.md`](DECISIONS.md).
