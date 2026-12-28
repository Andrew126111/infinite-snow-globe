# Infinite Snow Globe

![A glass snow globe on a dark desk at night, with a tiny glowing Times Square inside, and a painted postcard beside it](docs/hero.jpg)

New Year around the world, one snow globe inside the next. Pick up the globe, shake it, and fly in: the camera smashes through the glass and you are standing, full size, in the tiny square you were just holding. Count down with the crowd, see the one thing that cannot happen, and walk on to the next globe. New York, Tokyo, Kingston, Rio de Janeiro, Chongqing, Hội An, Giza, home, and back to the desk where it began. Scrolling, it is one continuous shot: no cuts and no loading screens.

It is a website. It runs on WebGPU, and on WebGL2 where that is missing.

| | |
| --- | --- |
| ![Hundreds of glass shards flying towards the camera above a square full of screens](docs/dive.jpg) | ![Giant screens and a packed crowd on both sides of a wet street, with a slim tower of screens at the end](docs/newyork.jpg) |
| **The dive.** Every shard bends and splits the light of the city behind it. | **New York.** You are the clock: the seconds only pass while you walk. |
| ![The towers of the square bend over the crowd into a tunnel of lit windows](docs/fold.jpg) | ![A glowing paper dragon flying low over a market street packed with people](docs/dragon.jpg) |
| **The last second.** Times Square folds up into the sky. | **Tokyo.** A paper dragon leaves its poster at the first temple bell of the year. |
| ![Fireworks hanging motionless over a snowy avenue full of people, beside a limestone hall](docs/kingston.jpg) | ![A glowing arch of sea water over a crowd in white, with fireworks shining through it](docs/rio.jpg) |
| **Kingston.** The clock strikes twelve and time stops, with the fireworks still in the air. | **Rio.** Everyone jumps seven waves, and the seventh stays standing. |
| ![A river full of lanterns bending through the night sky above golden stilt houses](docs/river.jpg) | ![A riverside street packed with people under strings of silk lanterns](docs/hoian.jpg) |
| **Chongqing.** At midnight the river leaves its bed and flows over the roofs. | **Hội An.** The river goes still, and shows another century. |
| ![A giant horse made of sand galloping over a lantern-lit camp near the pyramids](docs/horse.jpg) | ![A family in party hats round a kitchen table with a cake](docs/home.jpg) |
| **Giza.** Midnight beside the pyramids, until the sand gets up and runs. | **Home.** They kept a chair free for you. |

## What people do

Beside every globe stands a postcard from the place inside it. Pick it up to read how people there celebrate, something to try yourself, and how to say Happy New Year. The cards you find are yours to keep, and you can send one to a friend with a globe of that place and your own words in it. The last card is empty: it is for what your family does.

The sources are in [`docs/POSTCARDS.md`](docs/POSTCARDS.md). The pronunciations are written for English readers and have not been checked by native speakers.

## The story

Press **Tell me the story** on the desk. The keeper of the globe walks you through all eight places, explains what you see, and gives you one thing to carry from each midnight. At Home you find out who has been talking. It takes about 15 minutes, and you can scroll at any time.

The words appear as captions. The voice is an AI voice, George from [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M). To read it yourself instead, open `record.html` on the dev server: it shows every passage, records it and saves it. [`docs/STORY.md`](docs/STORY.md) has the script and explains how.

## Run it

```bash
npm install
npm run dev
```

You need Node 22 or newer. Click or press a key once and the sound starts.

## Controls

| | Mouse | Touch | Keyboard |
| --- | --- | --- | --- |
| Travel, dive, go back | scroll | swipe up / down | `W` `S` or `↑` `↓` |
| Look around | drag | swipe sideways | `A` `D` or `←` `→` |
| Pick up and shake the globe | drag the globe | drag the globe | |
| Touch things (people, lamps, cars, windows, the bus, fish) | click | tap | |
| Let your own giant hand shake the world | click the sky | tap the sky | `Space` |
| Go straight in | | | `Enter` |
| Storyteller on or off | button | button | `N` |
| Mute | button | button | `M` |

The name of the place, top left, opens a list of all places: jump to one, or read your postcards again. The buttons top right make a globe, open the settings (quality, calm mode), turn the storyteller off and mute. A red umbrella is hidden in every place. The dive also runs backwards: scroll back and the glass puts itself together again.

## How it works

### Two worlds, one camera

A globe is a sphere in one world. The city inside it is a separate scene in real metres, whose sky dome is *the same sphere* seen from inside. [`Portal`](src/core/portal.ts) holds the move, turn and scale between the two.

Every frame the main camera is pushed through that transform and draws the inner world from there. "Tiny city, normal camera" and "normal city, tiny camera" are the same picture. So when the camera crosses the glass, the engine can swap which world is the main one, and there is nothing to see. That is why the shot needs no cut. The inner world is the outer world of the next globe, so it can go on for ever.

### The glass

[`glass.ts`](src/globe/glass.ts) bends each view ray with the refractive index of water, then marches along the bent ray through the *depth buffer* of the inner world until it hits something. That gives real magnification and parallax, which shifting pixels cannot. Rays that hit nothing leave through the back of the ball, bend again and look up the room in a cube map. On top: Fresnel reflections, fingerprints, dust, scratches, and one small air bubble.

### The dive

- **Fracture** ([`fracture.ts`](src/globe/fracture.ts)): cracks run out from the point of impact and fork, shorter ones cross between them. The pieces cover the sphere exactly, and a unit test checks that.
- **Shards** ([`shards.ts`](src/globe/shards.ts)): each piece's flight is a formula of time and not a simulation. Slow motion is a slower clock, and scrolling back runs it in reverse, exactly. Each shard refracts the city with a little colour split and reflects its lights.
- **Path** ([`dive.ts`](src/globe/dive.ts)): one curve in one set of coordinates, from the desk to the street, so speed and direction have no joint at the glass.

### The snow

Snow in the globe is a compute shader ([`flakes.ts`](src/globe/flakes.ts)). The liquid turns at its own speed: it lags when you turn the glass and keeps going when you stop, and that lag is the whole swirl. Flakes land on roofs and pavements using a height map of the city, and lift again when you shake. How hard you shook is remembered, so you dive into a flurry or a blizzard.

### The city

[`buildings.ts`](src/worlds/street/buildings.ts) plans and builds the houses from a seed: brick bonds, stone sills, cornices, fire escapes, shop fronts, snow on every ledge. There are no rooms behind the windows. The glass shader follows the view ray into an imaginary room with walls, a lamp, furniture, curtains and sometimes someone awake.

When you break the glass, the part of the city that did not fit in the globe rises out of the snow, house by house.

The street folds in the vertex shader. Lighting is worked out with the *unfolded* positions, so a lamp keeps lighting its own bit of pavement while both hang above you. The countdown is a function of how far you have walked ([`midnight.ts`](src/worlds/newyork/midnight.ts)). At "1" the world's clock almost stops. Snow, confetti and steam are all formulas of that clock, so they hang in the air and can be walked through. Midnight strikes when the street lies flat again.

New York is modelled on Times Square. [`REFERENCE.md`](src/worlds/newyork/REFERENCE.md) lists what is measured, what is estimated from photographs and what is made up. Every advert on the screens is invented.

The people ([`crowd/`](src/worlds/crowd)) walk, talk, film and cheer. Each pose is worked out from the time, so they freeze and move on with everything else. New York has one crowd for each stretch of the street, and only the stretches near you are drawn. The fireworks ([`fireworks/`](src/worlds/fireworks)) are written down in advance, so the same moment always gives the same sky, forwards or backwards. Their sound arrives late, at 343 metres per second.

The drowned city, New York's older street under water, is no longer on the way, but globes that were shared with it still open it.

Tokyo ([`tokyo/`](src/worlds/tokyo)) follows the real way from Kaminarimon along Nakamise to Sensō-ji. Its [REFERENCE.md](src/worlds/tokyo/REFERENCE.md) says what is measured, estimated and invented. The dragon unfolds crease by crease and leaves a dragon-shaped blank on the poster.

Hoi An ([`hoian/`](src/worlds/hoian)) is one town drawn twice a frame, once for the street and once for the river, so the water can show another century. Its [REFERENCE.md](src/worlds/hoian/REFERENCE.md) says what is measured, estimated and invented.

Kingston ([`kingston/`](src/worlds/kingston)) is University Avenue at Queen's University, from Stauffer Library to Grant Hall. Its [REFERENCE.md](src/worlds/kingston/REFERENCE.md) says what is measured, estimated and invented. One clock drives the snow, the crowd, the banners and the fireworks, so all of them can stop on the same stroke.

Rio ([`rio/`](src/worlds/rio)) is Copacabana beach near lifeguard post 3. The buildings and the curve of the bay come from OpenStreetMap; its [REFERENCE.md](src/worlds/rio/REFERENCE.md) says what is measured, shortened and invented, and where the customs come from.

Chongqing ([`chongqing/`](src/worlds/chongqing)) is the stilt houses of Hongyadong and the river below them. Its [REFERENCE.md](src/worlds/chongqing/REFERENCE.md) says what is measured, estimated and invented. The river has one shape that travels from its bed to the sky, so its boats and lanterns go with it.

Giza ([`egypt/`](src/worlds/egypt)) is built from maps and photos of the real plateau; [REFERENCE.md](src/worlds/egypt/REFERENCE.md) says what is measured, what is estimated and what is invented. The horse is 84,000 grains that follow a galloping skeleton.

Home ([`home/`](src/worlds/home)) is nowhere in particular: a street, a house with a family in it, and a child's room with a globe on the desk. Its [REFERENCE.md](src/worlds/home/REFERENCE.md) says what is measured, estimated and invented.

### Worlds as modules

Every world has the same five functions: `preload`, `enter`, `update`, `exit`, `dispose` ([`types.ts`](src/worlds/types.ts)). At most two are in memory. The next one is built in small steps while you walk. If it is late, its globe is simply full of whirling snow until it is there.

### Lens and sound

[`lens.ts`](src/post/lens.ts) gathers depth of field and motion blur in one pass, then adds bloom, exposure, AgX tone mapping and a little grain. All sound except the storyteller's voice is synthesised in the browser ([`synth.ts`](src/audio/synth.ts)), with no audio files. Every world plays the same four chords on its own instruments, so they blend while you fall from one into the next.

### The storyteller

[`teller.ts`](src/story/teller.ts) decides what is told when. A passage begins at its spot on the walk, a sentence is never cut, and whoever hurries past two spots hears about the one in front of them. If the story walks for you, it goes just as fast as the words need. [`cut.ts`](src/story/cut.ts) finds the pauses in a recording, so the captions change with the voice.

### Globes in a link

Name, message and world are packed into the part of the address after `#`, which browsers do not send to the server. Text is length limited and only ever drawn as text ([`link.ts`](src/share/link.ts)).

All tuning values are in [`config.ts`](src/config.ts).

## Performance

Measured on the development Mac, 1440 × 810, medium quality (what a desktop with WebGPU gets by default):

| | |
| --- | --- |
| First picture, empty cache, 25 Mbit/s | 1.7 s, 3.1 MB |
| First picture, 9 Mbit/s | 3.7 s |
| City visible in the globe, 25 / 9 Mbit/s | 11 s / 20 s, 12.7 MB in total |
| Draw calls on the desk / in the streets / in the dive | about 180 / 400–500 / 425 |
| Triangles in the streets | 2.0–2.9 million |
| Particles, low / medium / high | 16,000 / 62,000 / 200,000 |
| Textures and geometries after lap one and lap two | identical |

Time per frame on the development Mac at medium quality, 1738 × 977, with frames overlapping as in a browser. 60 fps allows 16.7 ms:

| Dives | Places |
| --- | --- |
| 12.2–14.7 ms | 9.6–16.5 ms |

The heaviest spots are a few moments in New York, Chongqing and Hội An, at about 16 ms. `npm run perf` measures a stricter case, where each frame is finished before the next one starts, so its numbers are higher.

The impact was 95 ms at first. The big savings: whole and flying glass are separate draws, the lens blurs only what is blurry, and globes out of sight are not drawn. Worlds are built in 5 ms slices between frames, so loading does not freeze the picture. Phones and WebGL2 start on low, other machines on medium, and the resolution drops when frames get slow. High is chosen by hand in the settings.

## Checks

```bash
npm run check
```

runs types, lint, unit tests and the build. `npm run e2e` drives the site in your installed Chrome like a visitor: picks the globe up, shakes it, dives, goes round the whole loop twice and looks for leaks and console errors. Add `-- --gl` for WebGL2 or `-- --phone` for a phone screen. `npm run shots -- city:0.5` takes a picture anywhere on the track. `npm run load` measures the first visit.

## Roadmap

- **Time control:** hold to slow the snow, or turn day into night.
- **Photo mode,** and a shelf for the globes you have visited.

## Credits and licence

Code: [MIT](LICENSE). Models and textures are CC0 from Poly Haven, listed in [CREDITS.md](CREDITS.md).
