# The story

You have lost the way home, and it leads through seven midnights. The keeper of the globe goes with you, explains what you see, and gives you one thing in every place: a second, lightness, stillness, a wish, courage, memory, patience. At Home a giant eye looks in through the window, and you find out who has been talking.

The words are in [`src/story/script.ts`](../src/story/script.ts). Each passage begins at its own spot on the walk.

## How it plays

- **Tell me the story**, the button on the desk, starts it and walks for you, at the speed of the words. Scroll whenever you like; it carries on when you stop. All of it takes about 15 minutes.
- Without the button the keeper speaks as you travel yourself. A sentence is never cut off, and whoever hurries past something hears about the place they are at.
- The book, top right, or `N` turns the storyteller off. Muted, the captions stay.
- The voice is George, an AI voice from [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), saved as files, so it sounds the same for everybody. A passage without a recording has captions only.

## Record the voice yourself

A new recording replaces the AI voice for that passage. If you change the words of a passage, its recording has to be made again.

1. Run `npm run dev` and open http://localhost:5173/record.html. Allow the microphone.
2. Press Space, read the passage, press Space again. It is saved at once. `→` goes to the next one.
3. Reload the site and press **Tell me the story**. Recorded passages are spoken, made equally loud, and get a warm sound and a long echo.

Reading: slowly, almost whispering, as if to one child at bedtime, with a breath between the sentences. Close to the microphone, in a quiet room with soft things in it.

Recorded somewhere else, on a phone for example? One file per passage, named after it (`tokyo-3.m4a`), into `src/story/recordings/`, and delete the `.mp3` it replaces. `m4a` and `mp3` play in every browser.

The recordings become part of the repository and the website, so everybody who visits can hear and copy them.

## Where the facts come from

The customs are the sourced ones of [POSTCARDS.md](POSTCARDS.md): the ball since 1907 and its two dark winters, the 108 strokes, the long noodles, the cold swim, white clothes and seven waves, the family dinner, the first guest, the opening of the year. Places and sizes are in the `REFERENCE.md` of each world. That strangers in Asakusa wish each other well, that ages took the pyramid's smooth skin, and what the river and the dragon feel, is storytelling or general knowledge and was not looked up.

## The script

### The desk

- `desk-1`: Come closer. Closer still. You have found the globe that holds every midnight on Earth. I am its keeper. I have carried it since before there were clocks. You have wandered a long way from home. I know. And the way back leads through seven midnights. Each of them will give you one thing to carry. You will need them all. Shake the glass, if you like, and wake the snow. Then lean in, and do not be afraid when it breaks.

### New York

- `city-1`: This is Times Square, in New York, in the last minute of the year. These people have stood here for hours, in the cold, only to be together when it ends.
- `city-2`: Look at the walls of light. All year long they tell you to hurry. But tonight nobody is reading them. Tonight, everybody is looking up.
- `city-3`: There, high on the tower: the ball. It has come down its pole since 1907. For two winters the war kept it dark. The people came anyway, and stood together in silence.
- `city-4`: Listen. The last second has stopped. You are the clock here. Time moves only when you do.
- `city-5`: So the street forgets which way is up, and folds itself into the sky. Walk on between the windows. Hardly anyone has ever seen a second from the inside.
- `city-6`: Midnight. Now let it all come down. Look at the paper in the air. People wrote their wishes on it, by hand, and somebody threw them from the roofs.
- `city-7`: Take the first gift with you: one second, the whole of it. Most people never notice they were given one. And there, above the crowd, the next globe is already glowing.

### Tokyo

- `tokyo-1`: Softly now. This is Asakusa, in the old heart of Tokyo. Before you hangs a red lantern as heavy as ten people. Behind it begins the road to the temple.
- `tokyo-2`: Pass beneath it. On both sides the little shops glow like opened boxes. And at the end of the road, in the dark, a great bell is waiting.
- `tokyo-3`: Do you hear it? It will ring one hundred and eight times, once for every longing that weighs on a human heart. With each stroke, one of them is let go.
- `tokyo-4`: And see what the first stroke has set free. A dragon made of paper. All year it lay flat on an old poster. Now, crease by crease, it remembers how to fly.
- `tokyo-5`: It will not harm you. It is only paper and lantern light. But look how high a thing can rise, once it has put down everything heavy.
- `tokyo-6`: Through the inner gate now, to the great hall of Senso-ji. Smoke drifts from the burner, the pagoda keeps watch, and strangers wish each other well.
- `tokyo-7`: Tonight people here eat long, long noodles, and hope for a life to match. Your second gift is lightness. Leave one thing here that you no longer need to carry.

### Kingston

- `kingston-1`: Snow, and quiet. This is Kingston, in Canada, among the grey stone halls of Queen’s University. People have come out into the cold to wait for the clock.
- `kingston-2`: Walk down the avenue with them, under the lamps and the bare trees. Beyond the last roofs the great lake lies frozen. It is listening too.
- `kingston-3`: Now the tower begins to strike. Twelve strokes, one for each month that is leaving. Count them. Say goodbye to every one.
- `kingston-4`: And on the twelfth, nothing moves. The snow hangs where it was. The fireworks hold their breath. The whole night stands still, except for you.
- `kingston-5`: Somebody here was once so happy that they begged the night to stay. And for as long as you walk between these sparks, it does.
- `kingston-6`: Now let it go, gently. Time is not cruel. It has to move, or nothing new could ever reach you.
- `kingston-7`: In the morning, all across this country, people will run into ice-cold water, laughing, to begin the year awake. But you have your third gift already: stillness. Keep it for the loud days.

### Rio de Janeiro

- `rio-1`: Warm air. Salt. The sea rolls beneath you, and all of Copacabana is dressed in white.
- `rio-2`: They bring flowers for Iemanjá, the mother of the sea. The followers of Umbanda and Candomblé carried these prayers down to the water, and a whole city came after them.
- `rio-3`: Now jump! Seven waves, and with each of them a wish. Never turn your back on the sea. She is listening.
- `rio-4`: And the seventh wave does not fall. It rises, and bends, and stands, with every firework in heaven shining through it.
- `rio-5`: The sea takes what people give it, and it keeps their secrets. But tonight it wanted you to know that it had heard.
- `rio-6`: Candles burn in small hollows in the sand, out of the reach of the wind. Each of them is a name, or a hope, or a thank you.
- `rio-7`: Your fourth gift is a wish. Choose it well, and tell no one. I will know, of course. But I am very old, and very good at secrets.

### Chongqing

- `chongqing-1`: Mist now, and gold. This is Chongqing, in China. The city is so steep that a house can have one street at its feet, and another at its roof.
- `chongqing-2`: Eleven floors of lamps climb the cliff at Hongyadong. And the river has run past them all, patient and dark, always in the same bed.
- `chongqing-3`: But at midnight it has had enough of lying down. Watch the river. It is getting up.
- `chongqing-4`: Over the road it goes, and over the roofs, with its boats, and its lanterns, and every star that ever fell into it.
- `chongqing-5`: Climb the steps beneath it. What you hear above you is water, finding out that it can be sky.
- `chongqing-6`: The greatest feast is still to come here. At the lunar new year, families travel home from far away, for one big dinner. Rivers are not the only ones who leave their beds for something they love.
- `chongqing-7`: Take the fifth gift: courage. If a river can change its course, then so can you.

### Hội An

- `hoian-1`: Listen for the oars. We are drifting into Hội An, in Vietnam. Here the lanterns are made of silk, and the river wears their colours.
- `hoian-2`: People set paper lanterns on the water, each with a candle, and each with a wish. The river carries them past the old yellow houses, and never asks what they are for.
- `hoian-3`: Do you feel how old these stones are? So many feet have crossed them. Stay close to the water now. It has something to show you.
- `hoian-4`: Midnight. The wind drops, and the river lies as smooth as glass. Look down. Not at the lights. Beneath them.
- `hoian-5`: That is not a reflection. It is the same riverside, two hundred years ago. Someone is lighting the lamps, one by one. Someone has come to the door, to see who is there.
- `hoian-6`: Now hold on. The world is turning over.
- `hoian-7`: And now you are standing among them. Nobody who ever walked here is truly gone. They are only on the other side of the water.
- `hoian-8`: When the lunar new year comes, the first guest through a door here brings the luck of the whole year. So take the sixth gift: memory. And wherever you arrive, be a kind first guest.

### Giza

- `egypt-1`: And now, the oldest stones of all. Below you lie the pyramids of Giza, and beside them the lights of Cairo.
- `egypt-2`: The great one was taller once. The ages have taken its smooth white skin. And still it stands, and still we come.
- `egypt-3`: Hush. Do you feel that, under your feet?
- `egypt-4`: A horse, rising out of nothing but sand, as tall as a temple. It ran here before anyone gave it a name. Now it leaps, and lets itself fall.
- `egypt-5`: It is raining desert. Every grain was once a stone, and every stone was once a mountain. Nothing here is ever finished. It only changes its shape.
- `egypt-6`: The ancient people did not begin their year in winter. They waited for one bright star to return at dawn, and for the Nile to rise. They called that day the opening of the year.
- `egypt-7`: So here is your last gift: patience. Look at the hourglass. The sand runs out, and is turned over, and begins again. So does the year. And so do you.

### Home

- `home-1`: And here is a street you know. I will not say its name. The snow is deep, the lamps are warm, and it is a few minutes after midnight.
- `home-2`: The neighbours are out, watching the last of the fireworks. But look, there is a light on in that house. And somebody has cleared the path for you.
- `home-3`: The door is open. Come in, come in. Shake the snow from your coat.
- `home-4`: The tree is still lit. The cat has taken the best chair, as it always does.
- `home-5`: And here they are, around the table, with their paper hats on. Do you see it? They kept a chair free for you.
- `home-6`: Now up the stairs, quietly. Fifteen steps. Your feet still know them.
- `home-7`: A small room. A desk. A globe full of snow. You have been here before.
- `home-8`: Do not be frightened. The house is only trembling because I am holding it. Yes. That is my eye at the window. Did you never wonder whose hands were around the glass? I have carried you the whole way.
- `home-9`: One second. Lightness. Stillness. A wish. Courage. Memory. Patience. You thought they were gifts for the journey. But that is what a home is made of.

### Back at the desk

- `epilogue-1`: And here is the desk, just as you left it. The snow in the globe has not even settled. Seven midnights, and one road home. Now you know the way. Somewhere tonight, someone you love is looking out of a window. Make them a globe. Put your own words inside it, and send it to them. And when the year grows dark, shake it, and lean in close. I will be here.

### The drowned city (old links only)

- `drowned-1`: This is a midnight that very few remember. The sea came, and the city let it in.
- `drowned-2`: Look at the windows. The fish keep them bright now. And something very large is on its way to wish you a happy new year.
- `drowned-3`: Nothing is ever lost down here. It is only kept. Step into the bubble. It will carry you up.
