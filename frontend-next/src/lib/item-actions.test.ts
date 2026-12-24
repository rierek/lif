import { describe, expect, it, vi } from 'vitest';
import { itemActions } from './item-actions';

const all = () => ({ edit: vi.fn(), scope: vi.fn(), complete: vi.fn(), scrap: vi.fn(), remove: vi.fn() });

describe('itemActions', () => {
  it('offers Edit first and Delete last, only for the verbs the host has', () => {
    expect(itemActions('a', all()).map((a) => a.id)).toEqual(['edit', 'scope', 'complete', 'scrap', 'delete']);
    expect(itemActions('a', { remove: vi.fn() }).map((a) => a.id)).toEqual(['delete']);
    expect(itemActions('a', {})).toEqual([]);
  });

  it('offers no Complete and no Scrap for an item in an archive status', () => {
    expect(itemActions('a', { ...all(), archived: true }).map((a) => a.id)).toEqual(['edit', 'scope', 'delete']);
  });

  it('hands the menu button to the host when a dialog verb runs', () => {
    const verbs = all();
    const button = {} as HTMLElement;
    for (const action of itemActions('a', verbs)) action.run(button);
    expect(verbs.complete).toHaveBeenCalledWith('a', button);
    expect(verbs.scrap).toHaveBeenCalledWith('a', button);
    expect(verbs.remove).toHaveBeenCalledWith('a', button);
    expect(verbs.edit).toHaveBeenCalledWith('a');
  });

  it.each([
    ['stale', 'The list may be out of date. Changes are paused.'],
    ['read-only', 'The server refuses changes.']
  ] as const)('turns every write action off with the reason while the connection is %s; Scope stays on', (connection, reason) => {
    const actions = itemActions('a', { ...all(), connection });
    expect(actions.map((a) => [a.id, a.disabled])).toEqual([
      ['edit', reason],
      ['scope', undefined],
      ['complete', reason],
      ['scrap', reason],
      ['delete', reason]
    ]);
  });

  it('turns Complete and Scrap off with the reason the item gives; the other actions stay on', () => {
    const actions = itemActions('a', { ...all(), itemOff: (id) => (id === 'a' ? 'Save or cancel first.' : undefined) });
    expect(actions.filter((a) => a.disabled).map((a) => [a.id, a.disabled])).toEqual([
      ['complete', 'Save or cancel first.'],
      ['scrap', 'Save or cancel first.']
    ]);
    expect(itemActions('b', { ...all(), itemOff: (id) => (id === 'a' ? 'off' : undefined) }).every((a) => a.disabled === undefined)).toBe(true);
  });

  it('keeps every action on while the connection is live', () => {
    expect(itemActions('a', { ...all(), connection: 'live' }).every((a) => a.disabled === undefined)).toBe(true);
  });
});
