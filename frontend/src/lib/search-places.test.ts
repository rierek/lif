import { describe, expect, it } from 'vitest';
import { EMPTY_STATE, decode, encode } from '@/components/data-view/data-view';
import { placeWords, searchChoice, searchHint } from './search-places';

describe('search places', () => {
  it('holds the usual places and unknown names as no choice, and any other in one order', () => {
    expect(searchChoice(['body', 'title'])).toEqual([]);
    expect(searchChoice(['bogus'])).toEqual([]);
    expect(searchChoice(['meta', 'bogus', 'title', 'meta'])).toEqual(['title', 'meta']);
  });

  it('writes the places only with a search text and reads them back', () => {
    const state = { ...EMPTY_STATE, search: 'phone', searchIn: searchChoice(['meta', 'title']) };
    expect(encode(state).toString()).toBe('q=phone&in=title&in=meta');
    expect(decode(encode(state)).searchIn).toEqual(['title', 'meta']);
    expect(encode({ ...state, search: '' }).toString()).toBe('');
    expect(decode('in=title').searchIn).toEqual([]);
    expect(decode('q=phone').searchIn).toEqual([]);
    expect(decode('q=phone&in=nowhere').searchIn).toEqual([]);
  });

  it('names a choice in words', () => {
    expect([placeWords([]), placeWords(['title']), placeWords(['title', 'body', 'meta'])]).toEqual(['title, description', 'title', 'everywhere']);
    expect([searchHint([]), searchHint(['title']), searchHint(['meta']), searchHint(['body', 'meta'])]).toEqual([
      undefined,
      'Search titles…',
      'Search tags and fields…',
      'Search descriptions and fields…'
    ]);
  });
});
