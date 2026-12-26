import { describe, expect, it } from 'vitest';
import type { Row } from '@/lib/live-store';
import { linkValues, type LinkSource } from './relation-model';

const rows = new Map([['x-2', { title: 'Now', status: 'todo' } as Row], ['x-3', { title: 'Just linked' } as Row]]);
const source = (over: Partial<LinkSource> = {}): LinkSource => ({
  item: 'x-1',
  stored: { blockedBy: [{ id: 'x-2', title: 'Then' }], blockedItems: [{ id: 'x-9', title: 'Archived' }] },
  own: { blockedByIds: ['x-2', 'x-gone'], blockingIds: ['x-3'] },
  pending: {},
  rows,
  refusal: null,
  ...over
});

describe('linkValues', () => {
  it('lists the links of both files and the own ones the answer lacks, with the current titles', () => {
    const { blockedBy, blocking } = linkValues(source());
    // `x-gone` has no row and is not in the answer (archived): the read view does not show it either.
    expect(blockedBy).toEqual([{ id: 'x-2', title: 'Now', status: 'todo' }]);
    expect(blocking).toEqual([
      { id: 'x-9', title: 'Archived' },
      { id: 'x-3', title: 'Just linked' }
    ]);
  });

  it('adds a new link and marks a removed one', () => {
    const { blockedBy } = linkValues(source({ pending: { addBlockedBy: ['x-4'], removeBlockedBy: ['x-2'] } }));
    expect(blockedBy).toEqual([
      { id: 'x-2', title: 'Now', status: 'todo', removed: true },
      { id: 'x-4', title: 'x-4' }
    ]);
  });

  it('is loading without the answer', () => {
    expect(linkValues(source({ stored: null }))).toMatchObject({ blockedBy: null, blocking: null });
  });

  it('puts a refusal about a link under the list that added one', () => {
    const cycle = 'This link would make a loop: x-1, x-2. Remove it from Blocked by.';
    expect(linkValues(source({ refusal: cycle, pending: { addBlockedBy: ['x-2'] } })).refused).toBe('blockedBy');
    expect(linkValues(source({ refusal: 'x-1 already blocks x-2', pending: { addBlocking: ['x-2'] } })).refused).toBe('blocking');
    // A text nobody knows that speaks of blocking still goes under a link.
    expect(linkValues(source({ refusal: 'blocking is frozen', pending: { addBlocking: ['x-2'] } })).refused).toBe('blocking');
    expect(linkValues(source({ refusal: cycle, pending: { addBlockedBy: ['x-2'], addBlocking: ['x-3'] } })).refused).toBe('blockedBy');
    // A refusal of something else, or one without an added link, stays with the form.
    expect(linkValues(source({ refusal: 'title too long', pending: { addBlocking: ['x-2'] } })).refused).toBeNull();
    expect(linkValues(source({ refusal: cycle })).refused).toBeNull();
  });
});
