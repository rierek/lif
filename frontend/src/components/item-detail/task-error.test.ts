import { describe, expect, it } from 'vitest';
import { seeTaskText, setTaskError, taskError } from './task-error';

const read = (body: string, etag: string) => seeTaskText({ id: 'x-1', body, etag });

describe('the message of a refused tick', () => {
  it('stays while the text it was ticked on stands, and goes with another text', () => {
    setTaskError('x-1', { message: 'locked', from: 'e1', body: '- [ ] one' });
    read('- [ ] one', 'e1');
    read('- [ ] one', 'e2'); // another field changed
    expect(taskError('x-1')).toBe('locked');
    read('- [ ] one, reworded', 'e3');
    expect(taskError('x-1')).toBeUndefined();
  });

  it('after a conflict is about the text read next, not the one ticked on', () => {
    setTaskError('x-1', { message: 'changed', from: 'e1' });
    read('- [ ] one', 'e1'); // the old answer, still on screen
    read('- [ ] theirs', 'e2');
    expect(taskError('x-1')).toBe('changed');
    read('- [x] theirs', 'e3');
    expect(taskError('x-1')).toBeUndefined();
  });
});
