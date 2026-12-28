import { describe, expect, it } from 'vitest';
import { CLOSING, LETTERS, NOTE } from '../src/letters';
import { PLACES } from '../src/places';

describe('the traveller', () => {
  it('writes one card from every place, and none from anywhere else', () => {
    expect(Object.keys(LETTERS).sort()).toEqual(Object.keys(PLACES).sort());
  });
  it('writes no more than fits into the corner of a phone', () => {
    for (const text of [NOTE, CLOSING, ...Object.values(LETTERS)]) expect(text.length, text).toBeLessThanOrEqual(190);
  });
  it('keeps what the note promises: an umbrella to look for, a chair, and the seventh wish', () => {
    expect(NOTE).toContain('red umbrella');
    expect(NOTE).toContain('Save me a chair');
    expect(LETTERS.rio).toContain('saving the seventh');
    expect(LETTERS.home).toContain('seventh wish');
    expect(CLOSING).toContain('kept my chair');
  });
});
