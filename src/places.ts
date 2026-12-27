import type { WorldId } from './worlds/types';

/** What a place tells its visitors. Sources for every fact are in docs/POSTCARDS.md. */
export interface PlaceInfo {
  name: string;
  country: string;
  /** where exactly you land */
  spot: string;
  /** "Happy New Year" as people say it there */
  greeting: { text: string; lang: string; say: string; language: string };
  /** how they celebrate, and something to do yourself */
  celebrate: string;
  tryIt: string;
  /** part of the walk during which the crowd counts from ten, and midnight at the end of it */
  count?: { from: number; at: number };
}

const ENGLISH = { text: 'Happy New Year', lang: 'en', say: '', language: 'English' };

export const PLACES: Partial<Record<WorldId, PlaceInfo>> = {
  city: {
    name: 'New York', country: 'United States', spot: 'Times Square', greeting: ENGLISH,
    celebrate: 'A ball of light has slid down its pole above Times Square since 1907. Only in 1942 and 1943 did it stay dark, because of the war. The crowd came anyway, and stood silent for a minute.',
    tryIt: 'Count the last ten seconds out loud, with whoever is near.',
  },
  tokyo: {
    name: 'Tokyo', country: 'Japan', spot: 'Asakusa',
    greeting: { text: '明けましておめでとう', lang: 'ja', say: 'ah-keh-mah-shteh oh-meh-deh-toh', language: 'Japanese' },
    celebrate: 'Buddhist temples ring their great bell 108 times, once for each of the worldly desires people carry, so that everyone can start the year lighter.',
    tryIt: 'Eat soba on the last evening. Long noodles stand for a long life.',
    count: { from: 0.215, at: 0.3 },
  },
  kingston: {
    name: 'Kingston', country: 'Canada', spot: "Queen's University", greeting: ENGLISH,
    celebrate: 'On the first morning of the year, Canadians run into ice-cold water. Peter Pantages started it in Vancouver in 1920 with a handful of friends. Now towns all over the country do it.',
    tryIt: 'Too cold? Step outside barefoot and count to ten.',
    count: { from: 0.215, at: 0.3 },
  },
  rio: {
    name: 'Rio de Janeiro', country: 'Brazil', spot: 'Copacabana',
    greeting: { text: 'Feliz Ano Novo', lang: 'pt-BR', say: 'feh-LEEZ AH-noo NOH-voo', language: 'Portuguese' },
    celebrate: 'Everyone wears white and brings flowers for Iemanjá, mother of the sea. The custom comes from the Afro-Brazilian religions Umbanda and Candomblé.',
    tryIt: 'Jump over seven waves, one wish for each. Do not turn your back on the sea.',
  },
  chongqing: {
    name: 'Chongqing', country: 'China', spot: 'Hongyadong',
    greeting: { text: '新年快乐', lang: 'zh-Hans', say: 'sheen-nyen kwhy-luh', language: 'Chinese' },
    celebrate: 'Tonight is a party, but the great feast is still to come: Spring Festival, the lunar new year. Families travel home for one big dinner, and children get red envelopes with money inside.',
    tryIt: 'Serve a whole fish. The word for fish sounds like the word for plenty.',
    count: { from: 0.14, at: 0.235 },
  },
  hoian: {
    name: 'Hội An', country: 'Vietnam', spot: 'The old town',
    greeting: { text: 'Chúc mừng năm mới', lang: 'vi', say: 'chook moong nam moy', language: 'Vietnamese' },
    celebrate: 'The biggest new year here is Tết, by the moon, in January or February. Families wrap sticky rice cakes in leaves. The first guest through the door sets the luck of the whole year.',
    tryIt: 'Choose your first visitor well: someone cheerful and kind.',
  },
  egypt: {
    name: 'Giza', country: 'Egypt', spot: 'Beside the pyramids',
    greeting: { text: 'كل سنة وأنتم طيبين', lang: 'ar-EG', say: 'kol SA-na wen-to tay-ye-BEEN', language: 'Arabic' },
    celebrate: 'The ancient Egyptians called new year Wepet Renpet, the opening of the year. It belonged to midsummer, when the star Sirius came back at dawn and the Nile began to flood.',
    tryIt: 'Look for Sirius tonight. It is the brightest star in the sky.',
    count: { from: 0.125, at: 0.2 },
  },
  home: {
    name: 'Home', country: 'Wherever that is', spot: 'A few minutes after midnight', greeting: ENGLISH,
    celebrate: 'Every family has something it does on this night, and nobody else does it quite that way.',
    tryIt: '',
  },
};

/** Seconds the crowd still has to count: 10..1, 0 from the stroke on, null before that. */
export function countAt(count: { from: number; at: number }, t: number): number | null {
  if (t < count.from) return null;
  if (t >= count.at) return 0;
  return Math.max(1, Math.ceil(10 * (1 - (t - count.from) / (count.at - count.from))));
}
