import { describe, expect, it, vi } from 'vitest';
import { allowed, editTarget, INTERACTIONS, itemActions, keyStep, keyText, noParentReason, selectionActions, stepOff, targetOf } from './interactions';

const all = () => ({ edit: vi.fn(), scope: vi.fn(), complete: vi.fn(), scrap: vi.fn(), remove: vi.fn() });

describe('an item key', () => {
  const item = { kind: 'item', id: 'a' } as const;
  const rows = { kind: 'selection', ids: ['a', 'b'] } as const;
  const free = () => undefined;

  it('takes no step offline, without a target or on an item that is held', () => {
    expect(keyStep('status', item, true, free)).toBe('status');
    expect(keyStep('status', item, false, free)).toBeNull();
    expect(keyStep('status', rows, false, free)).toBeNull();
    expect(keyStep('status', { kind: 'none' }, true, free)).toBeNull();
    expect(keyStep('parent', item, true, () => 'Saving…')).toBeNull();
    // Checked rows say in the step itself why a row is held.
    expect(keyStep('status', rows, true, () => 'Saving…')).toBe('status');
  });

  it('takes no step on an item that is held or not listed, and no parent step where its type has no parent', () => {
    const types = [{ name: 'root', rank: 0, allowedParents: null }, { name: 'leaf', rank: 1, allowedParents: null }];
    const leaf = { type: 'leaf' };
    expect(stepOff('status', leaf, undefined, types)).toBeFalsy();
    expect(stepOff('status', leaf, 'Saving…', types)).toBeTruthy();
    expect(stepOff('status', undefined, undefined, types)).toBeTruthy();
    expect(stepOff('parent', leaf, undefined, types)).toBeFalsy();
    expect(stepOff('parent', { type: 'root' }, undefined, types)).toBeTruthy();
    expect(stepOff('status', { type: 'root' }, undefined, types)).toBeFalsy();
  });

  it('edits one item that can be edited now', () => {
    expect(editTarget(item, true, free)).toBe('a');
    expect(editTarget({ kind: 'selection', ids: ['b'] }, true, free)).toBe('b');
    expect(editTarget(rows, true, free)).toBeUndefined();
    expect(editTarget({ kind: 'none' }, true, free)).toBeUndefined();
    expect(editTarget(item, false, free)).toBeUndefined();
    expect(editTarget(item, true, () => 'Saving…')).toBeUndefined();
  });
});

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
    expect(itemActions('a', { ...all(), finished: true }).map((a) => a.id)).toEqual(['item.edit', 'item.scope', 'item.delete']);
  });

  const moves = () => ({ ...all(), waves: vi.fn(), copy: vi.fn(), create: vi.fn(), archive: vi.fn(), unarchive: vi.fn() });
  const ids = (verbs: Parameters<typeof itemActions>[1]) => itemActions('a', verbs).map((a) => a.id);

  it('offers Archive right before Delete to a finished item only', () => {
    expect(ids(moves())).toEqual(['item.edit', 'item.scope', 'go.waves', 'item.complete', 'item.scrap', 'item.copy', 'item.create', 'item.delete']);
    expect(ids({ ...moves(), finished: true })).toEqual(['item.edit', 'item.scope', 'go.waves', 'item.copy', 'item.archive', 'item.delete']);
  });

  it('gives an archived item Show waves, Copy and Unarchive, and nothing that edits or deletes it', () => {
    expect(ids({ ...moves(), finished: true, archived: true })).toEqual(['go.waves', 'item.copy', 'item.unarchive']);
  });

  it('turns Archive and Unarchive off with the reason of the connection or of the item', () => {
    for (const archived of [false, true]) {
      const move = archived ? 'item.unarchive' : 'item.archive';
      const off = (verbs: Parameters<typeof itemActions>[1]) => itemActions('a', { ...moves(), finished: true, archived, ...verbs }).find((a) => a.id === move)!.disabled;
      expect(off({ connection: 'stale' }), move).toBe('The list may be out of date. Changes are paused.');
      expect(off({ itemOff: () => 'Saving…' }), move).toBe('Saving…');
      expect(off({}), move).toBeUndefined();
    }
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

  it('offers "Show only items in …" for the ancestors: one by name, several in a submenu', () => {
    const showIn = vi.fn();
    const epic = { id: 'e', title: 'Epic' };
    const [one] = itemActions('a', { above: [epic], showIn });
    expect(one!.label).toBe('Show only items in “Epic”');
    one!.run(null);
    const [several] = itemActions('a', { above: [epic, { id: 'm', title: 'Milestone' }], showIn });
    expect(several!.items!.map((entry) => entry.label)).toEqual(['“Epic”', '“Milestone”']);
    several!.items![1]!.run(null);
    expect(showIn.mock.calls).toEqual([['e'], ['m']]);
    expect(itemActions('a', { above: [], showIn })).toEqual([]);
  });

  it('cuts a long title, so that the entry stays one line', () => {
    const [one] = itemActions('a', { above: [{ id: 'e', title: 'A title that is far too long for one line of a menu' }], showIn: () => {} });
    expect(one!.label).toBe('Show only items in “A title that is far too l…”');
    const [emoji] = itemActions('a', { above: [{ id: 'e', title: `${'x'.repeat(24)}🎉 and more` }], showIn: () => {} });
    expect(emoji!.label).toBe(`Show only items in “${'x'.repeat(24)}🎉…”`);
  });

describe('Copy in the item menu', () => {
  const copyOf = (verbs: Parameters<typeof itemActions>[1]) => itemActions('a', verbs).find((action) => action.id === 'item.copy')!;

  it('offers every format of the yank for one item, also a finished one and while nothing can be written', () => {
    const copy = vi.fn();
    const entry = copyOf({ copy, archived: true, connection: 'stale' });
    expect(entry.disabled).toBeUndefined();
    expect(entry.items!.map((format) => format.keys)).toEqual(['y y', 'y m', 'y t', 'y i', 'y u', 'y l', 'y f']);
    // Three groups: the item, the reference to it, its children.
    expect(entry.items!.filter((format) => format.separated).map((format) => format.id)).toEqual(['copy.line', 'copy.children']);
    entry.items![1].run(null);
    expect(copy).toHaveBeenCalledWith(['a'], 'copy.meta');
  });

  it('offers for several checked items only the formats that give one line each, for all of them', () => {
    const copy = vi.fn();
    const entry = selectionActions(['b', 'a'], { copy })[0]!;
    expect(entry.label).toBe('Copy 2 selected');
    expect(entry.items!.map((format) => format.id)).toEqual(['copy.line', 'copy.link']);
    entry.items![0].run(null);
    expect(copy).toHaveBeenCalledWith(['b', 'a'], 'copy.line');
  });
});

describe('the menu of the checked rows', () => {
  it('opens the palette steps for all of them, then copies them; it names none of the entries of one item', () => {
    const step = vi.fn();
    const button = {} as HTMLElement;
    const menu = selectionActions(['a', 'b'], { step, copy: vi.fn() });
    expect(menu.map((entry) => [entry.label, entry.keys])).toEqual([
      ['Set status…', 's'],
      ['Set type…', 't'],
      ['Set priority…', 'p'],
      ['Move to parent…', 'a'],
      ['Edit tags…', 'g'],
      ['Copy 2 selected', undefined]
    ]);
    expect(menu.at(-1)!.separated).toBe(true);
    menu[0]!.run(button);
    expect(step).toHaveBeenCalledWith('status', button);
  });

  it('turns the steps off while nothing can be written, and offers archived items the copy alone', () => {
    const stale = selectionActions(['a', 'b'], { step: vi.fn(), copy: vi.fn(), connection: 'stale' });
    expect(stale.map((entry) => entry.disabled !== undefined)).toEqual([true, true, true, true, true, false]);
    expect(selectionActions(['a', 'b'], { copy: vi.fn() }).map((entry) => entry.id)).toEqual(['item.copy']);
  });
});

describe('the fold entries of a tree row', () => {
  it('stand behind "Show only items in …", before "Show waves"', () => {
    const fold = [{ id: 'item.expand-all', label: 'Expand all below', run: () => {} }] as const;
    expect(itemActions('a', { scope: () => {}, waves: () => {}, fold }).map((entry) => entry.id)).toEqual(['item.scope', 'item.expand-all', 'go.waves']);
  });
});

describe('interaction map', () => {
  it('names every action once', () => {
    const ids = INTERACTIONS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives the reason of the sheet for an item an action does not fit', () => {
    const done = { status: 'completed', finished: true, container: false };
    expect(allowed('item.scope', done)).toBe('This item has no children.');
    expect(allowed('item.complete', done)).toBe('This item is already completed.');
    expect(allowed('item.scrap', { ...done, status: 'scrapped' })).toBe('This item is already scrapped.');
    expect(allowed('item.delete', done)).toBe(true);
    expect(allowed('item.archive', done)).toBe(true);
    const open = { status: 'todo', finished: false, container: true };
    expect(allowed('item.complete', open)).toBe(true);
    expect(allowed('item.archive', open)).toBe('Only finished items can be archived.');
    expect(allowed('item.edit', { ...done, archived: true })).toBe('This item is archived. Unarchive it to change it.');
    expect(allowed('copy.id', { ...done, archived: true })).toBe(true);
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
