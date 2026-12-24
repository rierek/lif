import { describe, expect, it } from 'vitest';
import { applyExtra, extraDifferences, extraRows, keyProblem, keysToOffer, nestedLines, settledExtra } from './extra-keys-model';

const uses = [
  { name: 'goal', count: 9 },
  { name: 'Goal_2', count: 3 },
  { name: 'owner', count: 2 }
];

describe('the keys "Add key" offers', () => {
  it('leaves out the keys of the item and matches a part of the name, in the order given', () => {
    expect(keysToOffer(uses, ['owner'], '')).toEqual([uses[0], uses[1]]);
    expect(keysToOffer(uses, [], 'OAL')).toEqual([uses[0], uses[1]]);
  });

  it('offers to create a name that differs from a listed one only in case, and not the listed one itself', () => {
    expect(keysToOffer([{ name: 'Owner' }], [], 'owner')).toEqual([{ name: 'Owner' }, { name: 'owner', create: true }]);
    expect(keysToOffer([{ name: 'Owner' }], [], 'Owner')).toEqual([{ name: 'Owner' }]);
    expect(keysToOffer([{ name: 'Owner' }], ['owner'], 'owner')).toEqual([{ name: 'Owner' }]);
  });

  it('never hides the key the person typed in full', () => {
    const many = [...Array.from({ length: 80 }, (_, i) => ({ name: `goal-${i}`, count: 9 })), { name: 'goal', count: 1 }];
    expect(keysToOffer(many, [], 'goal')).toContainEqual({ name: 'goal', count: 1 });
  });

  it('creates letters, digits, "_" and "-" only, and no key the item has', () => {
    expect(keyProblem('Sprint_2-a', [])).toBeNull();
    expect(keyProblem('a b', [])).toBe('Letters, digits, "_" and "-" are allowed.');
    expect(keyProblem('ä', [])).toBe('Letters, digits, "_" and "-" are allowed.');
    expect(keyProblem('goal', ['goal'])).toBe('This item already has the key goal.');
    expect(keyProblem('status', [])).toBe('status is a field of the item; pick another name.');
  });
});

describe('the rows of the form', () => {
  const stored = { retries: 3, done: false, links: { tickets: ['T-12'] }, goal: 'fast\r\nand small', note: null };

  it('are the stored keys by name, then the new ones in the order they were added', () => {
    const rows = extraRows(stored, { setExtra: [{ key: 'alpha', value: 'x' }] }, ['zeta', 'alpha']);
    expect(rows.map((row) => row.key)).toEqual(['done', 'goal', 'links', 'note', 'retries', 'zeta', 'alpha']);
  });

  it('show a scalar in a box, a list or a map as lines, and say what a Save does that one may not expect', () => {
    const rows = extraRows(stored, { setExtra: [{ key: 'retries', value: '4' }, { key: 'goal', value: '' }], unsetExtra: ['done'] }, ['fresh']);
    expect(rows).toEqual([
      { key: 'done', kind: 'removed', stored: 'false' },
      { key: 'goal', kind: 'value', value: '', stored: 'fast\nand small', hint: 'Saved as an empty value.' },
      { key: 'links', kind: 'nested', lines: 'tickets:\n  - T-12' },
      { key: 'note', kind: 'value', value: '', stored: '', hint: null },
      { key: 'retries', kind: 'value', value: '4', stored: '3', hint: 'Saved as text.' },
      { key: 'fresh', kind: 'value', value: '', stored: undefined, hint: 'A key without a value is not saved.' }
    ]);
  });
});

it('writes a nested value as indented lines', () => {
  expect(nestedLines({ docs: 'https://x', tickets: ['T-12', { id: 1, open: true }], none: [], empty: {} })).toBe(
    'docs: https://x\nempty: {}\nnone: []\ntickets:\n  - T-12\n  - id: 1\n    open: true'
  );
});

it('lists a changed key with its value on disk and the person’s, by name', () => {
  const stored = { a: 'old', b: 2, same: 'x' };
  const ops = { setExtra: [{ key: 'same', value: 'x' }, { key: 'new', value: 'n' }, { key: 'a', value: 'mine' }], unsetExtra: ['b', 'gone'] };
  expect(extraDifferences(stored, ops)).toEqual([
    { key: 'extra:a', label: 'a', disk: 'old', pending: 'mine' },
    { key: 'extra:b', label: 'b', disk: '2', pending: 'Removed' },
    { key: 'extra:new', label: 'new', disk: 'Not set', pending: 'n' }
  ]);
  expect(applyExtra(stored, ops)).toEqual({ a: 'mine', same: 'x', new: 'n' });
});

it('says which is which when the file holds a number and the person typed the same as text', () => {
  expect(extraDifferences({ retries: 4 }, { setExtra: [{ key: 'retries', value: '4' }] })).toEqual([{ key: 'extra:retries', label: 'retries', disk: '4 (number)', pending: '4 (text)' }]);
});

it('knows the changes the stored values already hold', () => {
  const stored = { goal: 'same', retries: 4, keep: 'x' };
  expect(settledExtra(stored, { setExtra: [{ key: 'goal', value: 'same' }, { key: 'retries', value: '4' }, { key: 'keep', value: 'y' }], unsetExtra: ['gone', 'keep2'] })).toEqual(['goal', 'gone', 'keep2']);
});
