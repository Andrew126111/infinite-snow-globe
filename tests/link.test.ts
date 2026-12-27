import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { cardFromHash, cleanText, decodeCard, encodeCard, SHARE_WORLDS } from '../src/share/link';

describe('share links', () => {
  it('round-trips text in any language', () => {
    const card = { name: 'Zoë 雪', message: 'Meet me under the lamp ❄️', world: 'city' as const };
    expect(decodeCard(encodeCard(card))).toEqual(card);
    expect(cardFromHash('#g=' + encodeCard(card))).toEqual(card);
  });
  it('is URL safe', () => {
    expect(encodeCard({ name: '???>>>', message: 'ÿÿÿ~~~', world: 'drowned' })).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it('keeps markup as plain text', () => {
    const c = decodeCard(encodeCard({ name: '<b>x</b>', message: '<img onerror=1>', world: 'city' }));
    expect(c?.message).toBe('<img onerror=1>');
  });
  it('limits length even when the link was made by hand', () => {
    const raw = btoa(JSON.stringify([1, 'a'.repeat(300), 'b'.repeat(300), 0])).replace(/=+$/, '');
    const c = decodeCard(raw)!;
    expect(c.name.length).toBe(CONFIG.share.maxName);
    expect(c.message.length).toBe(CONFIG.share.maxMessage);
  });
  it('strips control and direction characters', () => {
    expect(cleanText('a\u202Eb\u0000c\n\nd', 20)).toBe('a b c d');
  });
  it('rejects nonsense', () => {
    for (const bad of ['', '!!!', 'aGVsbG8', btoa('[2,"a","b",0]'), btoa('[1,"a","b",9]'), btoa('{"a":1}'), 'A'.repeat(5000)])
      expect(decodeCard(bad)).toBeNull();
  });
  it('never changes the number of a place, or links that people sent would open another one', () => {
    expect([...SHARE_WORLDS]).toEqual(['city', 'drowned', 'egypt', 'chongqing', 'kingston', 'tokyo', 'hoian', 'home', 'rio']);
  });
});
