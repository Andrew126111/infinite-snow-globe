import type { WorldId } from './worlds/types';

/**
 * The story: somebody with a red umbrella wanted to see how everyone else does midnight. You follow them from
 * place to place, and at last home. A card stands beside the globe of the place it was written in, so it says
 * where to look for them next. What is said about a custom has its source in docs/POSTCARDS.md.
 */
export const NOTE = 'I’ve gone to see how everyone else does midnight. Save me a chair. If you miss me, look for the red umbrella.';

export const LETTERS: Partial<Record<WorldId, string>> = {
  city: 'Times Square! Thousands of strangers, all waiting for the same second. I’m the one on the crossing with the red umbrella. I’ve never felt less alone.',
  tokyo: 'It gets so quiet here before the bell. They ring it 108 times, so everyone can let go of something. I’m in the temple yard, by the water, letting go of a few things too.',
  kingston: 'My umbrella is full of snow and I can’t feel my toes. I’m standing in the middle of the avenue to watch the fireworks. In the morning they jump into the lake. I’ll just wave.',
  rio: 'Everyone is in white, and I came in my winter coat. You jump seven waves and make a wish for each. I used up six on silly things. I’m saving the seventh.',
  chongqing: 'The big family dinner is still weeks away, but everyone here is already talking about going home for it. I’m at the railing by the river, and I keep thinking about our table.',
  hoian: 'I put a paper lantern on the river for each of us. Look for me on the little bridge. It’s so beautiful that I turned around to show you, and you weren’t there.',
  egypt: 'The pyramids have seen more than four thousand new years. I’m by the fires, looking at them. I’ve seen a whole night of midnights now, and I only miss one.',
  home: 'I still had my seventh wish. I’m using it to come home.',
};

/** Back at the desk. */
export const CLOSING = 'I made it, a few minutes late, and you had kept my chair. Now I want to know: what does midnight look like at your house?';
