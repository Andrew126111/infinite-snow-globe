# Hackathon submission

Text to paste into Devpost, and a script for the video. Everything in **[brackets]** still has to be filled in.

## Devpost text

**Name:** Infinite Snow Globe

**Tagline:** Follow a red umbrella through New Year's midnight around the world, one snow globe inside the next.

### The goal

Everyone celebrates New Year, but most of us only ever see our own version. This is a place where you can visit other people's midnight and learn what they do.

### What it does

You start at a desk with a snow globe. Shake it, scroll, and the camera smashes through the glass into Times Square just before midnight. Further on stands another globe with another place inside: Tokyo, Kingston, Rio de Janeiro, Chongqing, Hội An, Giza, and a family kitchen. Then you are back at the desk. Scrolling, it is one unbroken shot.

In most places the crowd counts down in its own language, and in every place one impossible thing happens. In Rio, people jump seven waves and the seventh stays standing.

Beside every globe is a postcard: a few words from the traveller you are following, how people there celebrate, something to try yourself, and how to say Happy New Year. You keep the cards you find and can send one to a friend. The last card is empty, for what your own family does.

### The story

On the desk lies a note: "I've gone to see how everyone else does midnight. Save me a chair." You follow whoever wrote it. They stand under a red umbrella somewhere in every place, and every postcard is from them. The first ones are excited, the later ones homesick. In Rio they jump the seven waves and save the last wish. At Home you find out what they used it for.

### How it was built

It runs in the browser with three.js on WebGPU, and on WebGL2 where that is missing. The world inside each globe is a full-size scene seen through a portal, so the camera can cross the glass without a cut. All sound is made in the browser, without audio files.

I chose the idea, the places and the direction, and gave feedback on each version. Claude wrote the code and ran the automated tests.

### What changed after testing

- **The places looked empty.** They gained crowds, stalls and street life.
- **Kingston did not look like the real campus.** It was rebuilt from photographs and maps of University Avenue, with Stauffer Library at the centre.
- **It was not clear that these were real places at New Year.** Place names, countdowns and postcards were added.
- **The narrator got in the way.** A voice used to explain each place. It talked over the scenes, and piled up when you scrolled fast. Now a traveller's note and postcards tell the story.
- **The picture went soft after a dive.** The automatic sharpness was corrected.
- **[What the people who tried it got stuck on, and what you changed]**

Automated tests drive the site like a visitor: two full laps, every countdown, every postcard, shared links, at desktop and phone size.

### Known limits

It has not been tried on a real phone. The pronunciations have not been checked by native speakers. **[Remove whichever is no longer true]**

### Credits

three.js. Models and textures: Poly Haven (CC0). Map data used as reference: OpenStreetMap contributors. Built with Claude. Sources for the traditions are in `docs/POSTCARDS.md`.

### Team

**[Your name: what you did. Any teammates: what they did.]**

### Links

- Site: **[address, once it is online]**
- Code: **[address, once it is public]**
- Video: **[address]**

## Video, two minutes

Record in Chrome, full screen, charger connected, sound on. Do one practice lap first.

| Time | Show | Say |
| --- | --- | --- |
| 0:00 | The note on the desk. Shake the globe, then dive | Read the note out loud: "I've gone to see how everyone else does midnight. Save me a chair." Then let the glass break. |
| 0:12 | Times Square, countdown, midnight | "Everyone celebrates New Year, but most of us only see our own. So I built a way to visit everyone else's." |
| 0:35 | The red umbrella in Tokyo, then pick up a postcard | "You're following someone. They're under the red umbrella in every place, and they leave you a postcard: what people do there, something to try, and how to say Happy New Year." |
| 0:50 | Rio's seventh wave | "In Rio you jump seven waves. Here, the seventh one stays." |
| 1:05 | Kingston | "This is Queen's University in Kingston **[your link to it, if you want to say it]**. The first version didn't look like it, so it was rebuilt from photos and maps." |
| 1:20 | A friend trying it for the first time | **[What they got stuck on, and what you changed]** |
| 1:45 | Home: the umbrella in the hall, the table, then the last postcard | "They made it home. The last card is empty. It's for what your family does." |
| 1:55 | Back at the desk | "Happy New Year." |

Use the list at the top left to jump between places, and cut the video where you jump.

## Going online

1. Make the repository public: GitHub → Settings → General → Danger Zone → Change visibility.
2. GitHub → Settings → Pages → Source: "GitHub Actions".
3. GitHub → Actions → "Deploy to GitHub Pages" → Run workflow.
4. Open https://andrew126111.github.io/infinite-snow-globe/ on a computer and on a phone.
