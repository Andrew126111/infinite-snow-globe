import type { WorldId } from '../worlds/types';

/**
 * The story, told by the keeper of the globe: you have lost the way home, and it leads through seven
 * midnights. Each gives you one thing to carry. At Home you find out who has been telling all this.
 *
 * Facts are the sourced ones of docs/POSTCARDS.md and of each world's REFERENCE.md; docs/STORY.md says which.
 */
export interface Passage {
  /** part of the walk at which it begins */
  at: number;
  /** one entry is one caption and one breath of the voice */
  text: readonly string[];
}

export const STORY: Record<WorldId, readonly Passage[]> = {
  desk: [
    { at: 0, text: [
      'Come closer. Closer still.',
      'You have found the globe that holds every midnight on Earth.',
      'I am its keeper. I have carried it since before there were clocks.',
      'You have wandered a long way from home. I know. And the way back leads through seven midnights.',
      'Each of them will give you one thing to carry. You will need them all.',
      'Shake the glass, if you like, and wake the snow. Then lean in, and do not be afraid when it breaks.',
    ] },
  ],

  city: [
    { at: 0.02, text: [
      'This is Times Square, in New York, in the last minute of the year.',
      'These people have stood here for hours, in the cold, only to be together when it ends.',
    ] },
    { at: 0.11, text: [
      'Look at the walls of light. All year long they tell you to hurry.',
      'But tonight nobody is reading them. Tonight, everybody is looking up.',
    ] },
    { at: 0.2, text: [
      'There, high on the tower: the ball. It has come down its pole since 1907.',
      'For two winters the war kept it dark. The people came anyway, and stood together in silence.',
    ] },
    { at: 0.335, text: [
      'Listen. The last second has stopped.',
      'You are the clock here. Time moves only when you do.',
    ] },
    { at: 0.46, text: [
      'So the street forgets which way is up, and folds itself into the sky.',
      'Walk on between the windows. Hardly anyone has ever seen a second from the inside.',
    ] },
    { at: 0.705, text: [
      'Midnight. Now let it all come down.',
      'Look at the paper in the air. People wrote their wishes on it, by hand, and somebody threw them from the roofs.',
    ] },
    { at: 0.86, text: [
      'Take the first gift with you: one second, the whole of it. Most people never notice they were given one.',
      'And there, above the crowd, the next globe is already glowing.',
    ] },
  ],

  tokyo: [
    { at: 0.02, text: [
      'Softly now. This is Asakusa, in the old heart of Tokyo.',
      'Before you hangs a red lantern as heavy as ten people. Behind it begins the road to the temple.',
    ] },
    { at: 0.14, text: [
      'Pass beneath it. On both sides the little shops glow like opened boxes.',
      'And at the end of the road, in the dark, a great bell is waiting.',
    ] },
    { at: 0.305, text: [
      'Do you hear it? It will ring one hundred and eight times, once for every longing that weighs on a human heart.',
      'With each stroke, one of them is let go.',
    ] },
    { at: 0.4, text: [
      'And see what the first stroke has set free.',
      'A dragon made of paper. All year it lay flat on an old poster. Now, crease by crease, it remembers how to fly.',
    ] },
    { at: 0.55, text: [
      'It will not harm you. It is only paper and lantern light.',
      'But look how high a thing can rise, once it has put down everything heavy.',
    ] },
    { at: 0.7, text: [
      'Through the inner gate now, to the great hall of Senso-ji.',
      'Smoke drifts from the burner, the pagoda keeps watch, and strangers wish each other well.',
    ] },
    { at: 0.86, text: [
      'Tonight people here eat long, long noodles, and hope for a life to match.',
      'Your second gift is lightness. Leave one thing here that you no longer need to carry.',
    ] },
  ],

  kingston: [
    { at: 0.02, text: [
      'Snow, and quiet. This is Kingston, in Canada, among the grey stone halls of Queen’s University.',
      'People have come out into the cold to wait for the clock.',
    ] },
    { at: 0.14, text: [
      'Walk down the avenue with them, under the lamps and the bare trees.',
      'Beyond the last roofs the great lake lies frozen. It is listening too.',
    ] },
    { at: 0.3, text: [
      'Now the tower begins to strike. Twelve strokes, one for each month that is leaving.',
      'Count them. Say goodbye to every one.',
    ] },
    { at: 0.53, text: [
      'And on the twelfth, nothing moves.',
      'The snow hangs where it was. The fireworks hold their breath. The whole night stands still, except for you.',
    ] },
    { at: 0.63, text: [
      'Somebody here was once so happy that they begged the night to stay.',
      'And for as long as you walk between these sparks, it does.',
    ] },
    { at: 0.735, text: [
      'Now let it go, gently. Time is not cruel.',
      'It has to move, or nothing new could ever reach you.',
    ] },
    { at: 0.86, text: [
      'In the morning, all across this country, people will run into ice-cold water, laughing, to begin the year awake.',
      'But you have your third gift already: stillness. Keep it for the loud days.',
    ] },
  ],

  rio: [
    { at: 0.015, text: [
      'Warm air. Salt. The sea rolls beneath you, and all of Copacabana is dressed in white.',
    ] },
    { at: 0.07, text: [
      'They bring flowers for Iemanjá, the mother of the sea.',
      'The followers of Umbanda and Candomblé carried these prayers down to the water, and a whole city came after them.',
    ] },
    { at: 0.245, text: [
      'Now jump! Seven waves, and with each of them a wish.',
      'Never turn your back on the sea. She is listening.',
    ] },
    { at: 0.46, text: [
      'And the seventh wave does not fall.',
      'It rises, and bends, and stands, with every firework in heaven shining through it.',
    ] },
    { at: 0.6, text: [
      'The sea takes what people give it, and it keeps their secrets.',
      'But tonight it wanted you to know that it had heard.',
    ] },
    { at: 0.74, text: [
      'Candles burn in small hollows in the sand, out of the reach of the wind.',
      'Each of them is a name, or a hope, or a thank you.',
    ] },
    { at: 0.87, text: [
      'Your fourth gift is a wish. Choose it well, and tell no one.',
      'I will know, of course. But I am very old, and very good at secrets.',
    ] },
  ],

  chongqing: [
    { at: 0.015, text: [
      'Mist now, and gold. This is Chongqing, in China.',
      'The city is so steep that a house can have one street at its feet, and another at its roof.',
    ] },
    { at: 0.095, text: [
      'Eleven floors of lamps climb the cliff at Hongyadong.',
      'And the river has run past them all, patient and dark, always in the same bed.',
    ] },
    { at: 0.24, text: [
      'But at midnight it has had enough of lying down.',
      'Watch the river. It is getting up.',
    ] },
    { at: 0.4, text: [
      'Over the road it goes, and over the roofs, with its boats, and its lanterns, and every star that ever fell into it.',
    ] },
    { at: 0.58, text: [
      'Climb the steps beneath it.',
      'What you hear above you is water, finding out that it can be sky.',
    ] },
    { at: 0.73, text: [
      'The greatest feast is still to come here. At the lunar new year, families travel home from far away, for one big dinner.',
      'Rivers are not the only ones who leave their beds for something they love.',
    ] },
    { at: 0.88, text: [
      'Take the fifth gift: courage.',
      'If a river can change its course, then so can you.',
    ] },
  ],

  hoian: [
    { at: 0.015, text: [
      'Listen for the oars. We are drifting into Hội An, in Vietnam.',
      'Here the lanterns are made of silk, and the river wears their colours.',
    ] },
    { at: 0.14, text: [
      'People set paper lanterns on the water, each with a candle, and each with a wish.',
      'The river carries them past the old yellow houses, and never asks what they are for.',
    ] },
    { at: 0.27, text: [
      'Do you feel how old these stones are? So many feet have crossed them.',
      'Stay close to the water now. It has something to show you.',
    ] },
    { at: 0.475, text: [
      'Midnight. The wind drops, and the river lies as smooth as glass.',
      'Look down. Not at the lights. Beneath them.',
    ] },
    { at: 0.52, text: [
      'That is not a reflection. It is the same riverside, two hundred years ago.',
      'Someone is lighting the lamps, one by one. Someone has come to the door, to see who is there.',
    ] },
    { at: 0.61, text: [
      'Now hold on. The world is turning over.',
    ] },
    { at: 0.725, text: [
      'And now you are standing among them.',
      'Nobody who ever walked here is truly gone. They are only on the other side of the water.',
    ] },
    { at: 0.86, text: [
      'When the lunar new year comes, the first guest through a door here brings the luck of the whole year.',
      'So take the sixth gift: memory. And wherever you arrive, be a kind first guest.',
    ] },
  ],

  egypt: [
    { at: 0.015, text: [
      'And now, the oldest stones of all. Below you lie the pyramids of Giza, and beside them the lights of Cairo.',
    ] },
    { at: 0.075, text: [
      'The great one was taller once. The ages have taken its smooth white skin.',
      'And still it stands, and still we come.',
    ] },
    { at: 0.205, text: [
      'Hush. Do you feel that, under your feet?',
    ] },
    { at: 0.262, text: [
      'A horse, rising out of nothing but sand, as tall as a temple.',
      'It ran here before anyone gave it a name. Now it leaps, and lets itself fall.',
    ] },
    { at: 0.43, text: [
      'It is raining desert. Every grain was once a stone, and every stone was once a mountain.',
      'Nothing here is ever finished. It only changes its shape.',
    ] },
    { at: 0.68, text: [
      'The ancient people did not begin their year in winter. They waited for one bright star to return at dawn, and for the Nile to rise.',
      'They called that day the opening of the year.',
    ] },
    { at: 0.84, text: [
      'So here is your last gift: patience. Look at the hourglass.',
      'The sand runs out, and is turned over, and begins again. So does the year. And so do you.',
    ] },
  ],

  home: [
    { at: 0.015, text: [
      'And here is a street you know. I will not say its name.',
      'The snow is deep, the lamps are warm, and it is a few minutes after midnight.',
    ] },
    { at: 0.13, text: [
      'The neighbours are out, watching the last of the fireworks.',
      'But look, there is a light on in that house. And somebody has cleared the path for you.',
    ] },
    { at: 0.27, text: [
      'The door is open. Come in, come in. Shake the snow from your coat.',
    ] },
    { at: 0.355, text: [
      'The tree is still lit. The cat has taken the best chair, as it always does.',
    ] },
    { at: 0.445, text: [
      'And here they are, around the table, with their paper hats on.',
      'Do you see it? They kept a chair free for you.',
    ] },
    { at: 0.56, text: [
      'Now up the stairs, quietly. Fifteen steps. Your feet still know them.',
    ] },
    { at: 0.69, text: [
      'A small room. A desk. A globe full of snow. You have been here before.',
    ] },
    { at: 0.74, text: [
      'Do not be frightened. The house is only trembling because I am holding it.',
      'Yes. That is my eye at the window.',
      'Did you never wonder whose hands were around the glass? I have carried you the whole way.',
    ] },
    { at: 0.87, text: [
      'One second. Lightness. Stillness. A wish. Courage. Memory. Patience.',
      'You thought they were gifts for the journey. But that is what a home is made of.',
    ] },
  ],

  // no longer on the way; older links still lead here
  drowned: [
    { at: 0.02, text: [
      'This is a midnight that very few remember. The sea came, and the city let it in.',
    ] },
    { at: 0.3, text: [
      'Look at the windows. The fish keep them bright now.',
      'And something very large is on its way to wish you a happy new year.',
    ] },
    { at: 0.75, text: [
      'Nothing is ever lost down here. It is only kept.',
      'Step into the bubble. It will carry you up.',
    ] },
  ],
};

/** What is said when the way has led back to the desk. */
export const EPILOGUE: readonly Passage[] = [
  { at: 0, text: [
    'And here is the desk, just as you left it. The snow in the globe has not even settled.',
    'Seven midnights, and one road home. Now you know the way.',
    'Somewhere tonight, someone you love is looking out of a window.',
    'Make them a globe. Put your own words inside it, and send it to them.',
    'And when the year grows dark, shake it, and lean in close. I will be here.',
  ] },
];

/** The words of a place. The desk has other ones when you come back to it. The name is also the first part of the recordings' names. */
export const chapter = (id: WorldId, step: number): { name: string; passages: readonly Passage[] } =>
  id === 'desk' && step > 0 ? { name: 'epilogue', passages: EPILOGUE } : { name: id, passages: STORY[id] };

/** Seconds a calm reader needs for a sentence. */
export const secondsFor = (text: string): number => 0.9 + text.split(/\s+/).length * 0.4;
