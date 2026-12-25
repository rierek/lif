import { describe, expect, it, vi } from 'vitest';
import { itemActions } from './interactions';
import { moveActions } from './move-actions';

const types = [
  { name: 'epic', rank: 0, allowedParents: null },
  { name: 'task', rank: 1, allowedParents: null }
];
const verbs = { place: vi.fn(), unparent: vi.fn(), moveToParent: vi.fn() };
const off = (at: number, of: number, parentId: string | null = 'p', type = 'task') => {
  const [move, parent] = moveActions('a', { type, parentId }, { at, of }, types, verbs);
  return [...move!.items!.map((entry) => entry.disabled), parent!.disabled];
};

describe('the move entries', () => {
  it('stand between Scrap and Copy, five under "Move"', () => {
    const actions = itemActions('a', { scrap: () => {}, copy: () => {}, move: moveActions('a', { type: 'task', parentId: 'p' }, { at: 2, of: 3 }, types, verbs) });
    expect(actions.map((action) => action.label)).toEqual(['Scrap', 'Move', 'Move to parent…', 'Copy']);
    expect(actions[1]!.items!.map((entry) => entry.label)).toEqual(['To the top', 'One up', 'One down', 'To the bottom', 'Out of its parent']);
  });

  it('are off, with a reason, where they would change nothing', () => {
    const first = 'Already the first with this status.';
    const last = 'Already the last with this status.';
    const alone = 'No other sibling has this status.';
    const none = undefined;
    expect(off(2, 3)).toEqual([none, none, none, none, none, none]);
    expect(off(1, 2)).toEqual([first, first, none, none, none, none]);
    expect(off(2, 2)).toEqual([none, none, last, last, none, none]);
    expect(off(1, 1, null)).toEqual([alone, alone, alone, alone, 'It has no parent.', none]);
    expect(off(1, 2, null, 'epic').at(-1)).toBe('An item of type epic has no parent.');
  });

  it('are off as a whole while nothing can be written', () => {
    const [move, parent] = itemActions('a', { connection: 'read-only', move: moveActions('a', { type: 'task' }, { at: 1, of: 2 }, types, verbs) });
    expect([move!.disabled, parent!.disabled]).toEqual([expect.any(String), move!.disabled]);
  });
});
