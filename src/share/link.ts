import { CONFIG } from '../config';

export const SHARE_WORLDS = ['city', 'drowned', 'egypt', 'chongqing', 'kingston', 'tokyo', 'hoian', 'home', 'rio'] as const;
export type ShareWorld = (typeof SHARE_WORLDS)[number];
export interface GlobeCard {
  name: string;
  message: string;
  world: ShareWorld;
}

/** Removes control and direction-changing characters, squeezes spaces and cuts to a length in whole characters. */
export function cleanText(input: unknown, max: number): string {
  if (typeof input !== 'string') return '';
  const flat = input
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cs}\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(flat).slice(0, max).join('').trim();
}

/** Packs a card into a URL-safe string. Everything lives in the link; nothing is stored anywhere. */
export function encodeCard(card: GlobeCard): string {
  const json = JSON.stringify([
    1,
    cleanText(card.name, CONFIG.share.maxName),
    cleanText(card.message, CONFIG.share.maxMessage),
    SHARE_WORLDS.indexOf(card.world),
  ]);
  let binary = '';
  for (const b of new TextEncoder().encode(json)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Reads a card from a link. Links come from strangers, so anything odd returns null instead of guessing. */
export function decodeCard(encoded: string): GlobeCard | null {
  if (encoded.length > 1200 || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    const data: unknown = JSON.parse(json);
    if (!Array.isArray(data) || data[0] !== 1) return null;
    const name = cleanText(data[1], CONFIG.share.maxName);
    const message = cleanText(data[2], CONFIG.share.maxMessage);
    const world = SHARE_WORLDS[data[3] as number];
    if (!world || (!name && !message)) return null;
    return { name, message, world };
  } catch {
    return null;
  }
}

export const cardFromHash = (hash: string): GlobeCard | null => {
  const m = /^#g=(.+)$/.exec(hash);
  return m ? decodeCard(m[1]!) : null;
};
