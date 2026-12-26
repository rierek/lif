import { describe, expect, it } from 'vitest';
import { toLf, withEndings } from './line-endings';

const MIXED = 'one\r\ntwo\nthree\rfour\r\nfive';

describe('the line endings of an edited text', () => {
  it('gives an unchanged text back as it was', () => {
    expect(withEndings(MIXED, toLf(MIXED))).toBe(MIXED);
    expect(withEndings('a\nb', 'a\nb\nc')).toBe('a\nb\nc');
  });

  it('keeps the ending of every untouched line, also between two changes', () => {
    expect(withEndings(MIXED, 'ONE\ntwo\nthree\nfour\nFIVE')).toBe('ONE\r\ntwo\nthree\rfour\r\nFIVE');
  });

  it('ends a new line like the line before it', () => {
    expect(withEndings(MIXED, 'one\ntwo\nnew\nthree\nfour\nfive')).toBe('one\r\ntwo\nnew\nthree\rfour\r\nfive');
    expect(withEndings(MIXED, `${toLf(MIXED)}\nsix`)).toBe(`${MIXED}\r\nsix`);
  });
});
