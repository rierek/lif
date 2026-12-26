import { describe, expect, it } from 'vitest';
import { toggleTask } from './task-toggle';

describe('toggleTask', () => {
  it.each([
    ['- [ ] a', '- [x] a'],
    ['- [x] a', '- [ ] a'],
    ['- [X] a', '- [ ] a']
  ])('turns %s into %s', (from, to) => expect(toggleTask(from, 2)).toBe(to));

  it('switches only the clicked one of two identical task lines and keeps every other byte', () => {
    const source = '* [ ] same\r\n* [ ] same\r\n';
    expect(toggleTask(source, source.lastIndexOf('['))).toBe('* [ ] same\r\n* [x] same\r\n');
  });
});
