import { describe, expect, it, vi } from 'vitest';
import { allowed, INTERACTIONS, itemActions, keyText, noParentReason, targetOf } from './interactions';

const all = () => ({ edit: vi.fn(), scope: vi.fn(), complete: vi.fn(), scrap: vi.fn(), remove: vi.fn() });

describe('itemActions', () => {
  it('puts New child before Delete, not on a finished item', () => {
    const verbs = { ...all(), create: vi.fn() };
    expect(itemActions('a', verbs).map((a) => a.id).slice(-2)).toEqual(['item.create', 'item.delete']);
    expect(itemActions('a', { ...verbs, archived: true }).map((a) => a.id)).not.toContain('item.create');
    expect(itemActions('a', { ...verbs, connection: 'stale' }).find((a) => a.id === 'item.create')!.disabled).toBeDefined();
  });

  it('offers Edit first and Delete last, only for the verbs the host has', () => {
    expect(itemActions('a', all()).map((a) => a.id)).toEqual(['item.edit', 'item.scope', 'item.complete', 'item.scrap', 'item.delete']);
    expect(itemActions('a', { remove: vi.fn() }).map((a) => a.id)).toEqual(['item.delete']);
    expect(itemActions('a', {})).toEqual([]);
  });

  it('offers no Complete and no Scrap for an item in an archive status', () => {
    expect(itemActions('a', { ...all(), archived: true }).map((a) => a.id)).toEqual(['item.edit', 'item.scope', 'item.delete']);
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
      ['item.edit', reason],
      ['item.scope', undefined],
      ['item.complete', reason],
      ['item.scrap', reason],
      ['item.delete', reason]
    ]);
  });

  it('turns Complete and Scrap off with the reason the item gives; the other actions stay on', () => {
    const actions = itemActions('a', { ...all(), itemOff: (id) => (id === 'a' ? 'Save or cancel first.' : undefined) });
    expect(actions.filter((a) => a.disabled).map((a) => [a.id, a.disabled])).toEqual([
      ['item.complete', 'Save or cancel first.'],
      ['item.scrap', 'Save or cancel first.']
    ]);
    expect(itemActions('b', { ...all(), itemOff: (id) => (id === 'a' ? 'off' : undefined) }).every((a) => a.disabled === undefined)).toBe(true);
  });

  it('keeps every action on while the connection is live', () => {
    expect(itemActions('a', { ...all(), connection: 'live' }).every((a) => a.disabled === undefined)).toBe(true);
  });
});

describe('interaction map', () => {
  it('names every action once', () => {
    const ids = INTERACTIONS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives the reason of the sheet for an item an action does not fit', () => {
    const done = { status: 'completed', archived: true, container: false };
    expect(allowed('item.scope', done)).toBe('This item has no children.');
    expect(allowed('item.complete', done)).toBe('This item is already completed.');
    expect(allowed('item.scrap', { ...done, status: 'scrapped' })).toBe('This item is already scrapped.');
    expect(allowed('item.delete', done)).toBe(true);
    expect(allowed('item.complete', { status: 'todo', archived: false, container: true })).toBe(true);
  });

  it('says from the configuration that a type takes no parent', () => {
    const type = (name: string, rank: number | null, allowedParents: string[] | null = null) => ({ name, rank, allowedParents });
    const types = [type('saga', 1), type('epic', 2), type('note', null), type('island', 3, [])];
    expect(['saga', 'island', 'epic', 'note', 'unknown'].map((name) => noParentReason(name, types))).toEqual([
      'An item of type saga has no parent.',
      'An item of type island has no parent.',
      undefined,
      undefined,
      undefined
    ]);
  });

  const none = new Set<string>();
  it.each([
    ['the drawer with the focus, although rows are checked', { drawerFocus: 'd', checked: new Set(['a']), rowFocus: null, drawer: 'd' }, { kind: 'item', id: 'd' }],
    ['the checked rows before the focused row', { drawerFocus: null, checked: new Set(['a', 'b']), rowFocus: 'c', drawer: 'd' }, { kind: 'selection', ids: ['a', 'b'] }],
    ['the focused row before an open drawer', { drawerFocus: null, checked: none, rowFocus: 'c', drawer: 'd' }, { kind: 'item', id: 'c' }],
    ['the open drawer', { drawerFocus: null, checked: none, rowFocus: null, drawer: 'd' }, { kind: 'item', id: 'd' }],
    ['nothing', { drawerFocus: null, checked: none, rowFocus: null, drawer: null }, { kind: 'none' }]
  ])('names as target %s', (_, at, target) => {
    expect(targetOf(at)).toEqual(target);
  });

  it('writes a key as the keyboard of the person has it', () => {
    expect([keyText('Mod+k', true), keyText('Mod+k', false), keyText('ArrowDown'), keyText(' '), keyText('Mod+Shift+c', false), keyText('Alt+ArrowUp', true)]).toEqual(['⌘K', 'Ctrl K', '↓', 'Space', 'Ctrl Shift C', '⌥↑']);
  });
});
