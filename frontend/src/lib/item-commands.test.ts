import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Placement } from '@/graphql/writes/generated';
import { archiveItems, fixItem, moveItem, movedOut, removeLinks, unarchiveItem } from './item-commands';
import { holdUntilListed } from './held-back';
import { writeItem } from './palette-write';
import type * as PaletteWrite from './palette-write';
import { commandsRunning, itemOffs } from './item-off';
import type { Row } from './live-store';
import { BatchError, ConflictError, NoAnswerError, PartialWriteError, type ItemChange } from './mutate';

const { updateItems, placeItem, state, store, versioned, version } = vi.hoisted(() => ({ versioned: vi.fn(async () => {}), version: vi.fn((): string | undefined => undefined), updateItems: vi.fn(), placeItem: vi.fn(), state: vi.fn(), store: new Map<string, unknown>() }));
vi.mock('./live-store', () => ({ liveStore: { getSnapshot: () => ({ rows: store }), subscribe: () => () => {} } }));
vi.mock('./mutator', () => ({ mutator: { updateItems, placeItem } }));
vi.mock('./client', () => ({ client: { query: () => ({ toPromise: state }) } }));
vi.mock('./use-item-write', () => ({ itemWriter: { version, view: () => ({ state: 'idle' }), unsaved: () => false } }));
vi.mock('./arrived', () => ({ arrived: async () => {}, departed: async () => {}, versioned }));
vi.mock('./palette-write', async (load) => {
  const real = await load<typeof PaletteWrite>();
  return { ...real, writeItem: vi.fn(real.writeItem) };
});

const row = (id: string, title: string) => ({ id, title, etag: `${id}-v1` }) as Row;
const alpha = row('a', 'Alpha');
const beta = row('b', 'Beta');
/** The server writes what it is sent and answers each with its next version. */
const writes = async (changes: ItemChange[]) => changes.map(({ id }) => ({ id, etag: `${id}-v2` }));
const sent = (call: number) => (updateItems.mock.calls[call]![0] as ItemChange[]).map(({ id, etag, patch }) => [id, etag, patch.archived]);
const refused = (code: string, message: string, id = 'a') => new BatchError(message, code, [{ id, code, message }], [], []);

beforeEach(() => {
  updateItems.mockReset().mockImplementation(writes);
  state.mockReset();
  itemOffs.clear();
});

describe('archiveItems', () => {
  it('says that the item changed when its row left the list before the command ran, and holds nothing', async () => {
    expect(await archiveItems([])).toEqual({ message: 'Nothing was changed. The item changed meanwhile.' });
    expect(updateItems).not.toHaveBeenCalled();
    expect(commandsRunning.size).toBe(0);
  });

  it('names a file in the way, with its path under the sentence, for both moves', async () => {
    const taken = (path: string) => new BatchError('x', 'VALIDATION_ERROR', [{ id: 'a', code: 'VALIDATION_ERROR', message: `cannot archive a: ${path} exists already`, takenPath: path }], [], []);
    updateItems.mockRejectedValueOnce(taken('archive/a--x.md'));
    expect(await archiveItems([alpha])).toEqual({
      message: '“Alpha” was not archived: the archive already has a file with its name. Rename or remove that file, then try again.',
      detail: 'archive/a--x.md'
    });
    state.mockResolvedValue({ data: { item: { ...alpha, archived: true } } });
    updateItems.mockRejectedValueOnce(taken('a--x.md'));
    expect(await unarchiveItem('a')).toMatchObject({
      message: '“Alpha” was not unarchived: the items folder already has a file with its name. Rename or remove that file, then try again.',
      detail: 'a--x.md'
    });
  });

  it('names the first of several refused items and counts the others', async () => {
    const failures = [{ id: 'a', code: 'VALIDATION_ERROR', message: 'no' }, { id: 'b', code: 'VALIDATION_ERROR', message: 'no' }];
    updateItems.mockRejectedValueOnce(new BatchError('no', 'VALIDATION_ERROR', failures, [], []));
    expect((await archiveItems([alpha])).message).toBe('Nothing was changed. no And 1 more.');
  });

  it('says of a refused Undo that the item is still archived, only when the server says so', async () => {
    const said = await archiveItems([alpha]);
    updateItems.mockRejectedValue(refused('CONFLICT', 'etag mismatch'));
    state.mockResolvedValue({ data: { item: { archived: true } } });
    expect(await said.undo!()).toEqual({ message: 'Nothing was undone. “Alpha” changed since. It is still archived.', open: { label: 'Open', item: 'a' } });
    state.mockResolvedValue({ data: { item: { archived: false } } });
    expect(await said.undo!()).toEqual({ message: 'Nothing was undone. “Alpha” changed since.' });
  });

  it('names where the item is after the Undo of an Unarchive', async () => {
    state.mockResolvedValue({ data: { item: { ...alpha, archived: true } } });
    const said = await unarchiveItem('a');
    expect((await said.undo!()).message).toBe('Archived “Alpha” again.');
  });
  it('moves all in one call and undoes on the versions the move returned', async () => {
    const said = await archiveItems([alpha, beta]);
    expect(said.message).toBe('Archived 2 items.');
    expect(sent(0)).toEqual([['a', 'a-v1', true], ['b', 'b-v1', true]]);
    const undone = await said.undo!();
    expect(sent(1)).toEqual([['a', 'a-v2', false], ['b', 'b-v2', false]]);
    expect(said.open).toEqual({ label: 'Open archive', reveal: 'a' });
    expect(undone).toEqual({ message: 'Restored 2 items.', undo: undefined });
  });

  it('says that nothing was undone once the item changed', async () => {
    const said = await archiveItems([alpha]);
    expect(said.message).toBe('Archived “Alpha”.');
    updateItems.mockRejectedValue(refused('CONFLICT', 'etag mismatch'));
    state.mockResolvedValue({ data: { item: null } });
    expect(await said.undo!()).toEqual({ message: 'Nothing was undone. “Alpha” changed since.' });
  });

  it.each([
    [refused('CONFLICT', 'etag mismatch', 'b'), 'Nothing was changed. “Beta” changed on disk. Try again.'],
    [refused('VALIDATION_ERROR', 'cannot archive b: archive/b.md exists already', 'b'), 'Nothing was changed. cannot archive b: archive/b.md exists already'],
    [new NoAnswerError(), 'No answer from the server. The change may have been saved.']
  ])('answers a failed write with its reason and no Undo (%#)', async (error, message) => {
    updateItems.mockRejectedValue(error);
    expect(await archiveItems([alpha, beta])).toEqual({ message });
    expect(commandsRunning.size).toBe(0);
  });

  it('offers Undo for what a write that stopped had moved', async () => {
    updateItems.mockRejectedValueOnce(new BatchError('failed', 'VALIDATION_ERROR', [{ id: 'b', code: 'VALIDATION_ERROR', message: 'disk full' }], [{ id: 'a', etag: 'a-v2' }], []));
    const said = await archiveItems([alpha, beta]);
    expect(said.message).toBe('Archived 1 of 2 items. disk full');
    await said.undo!();
    expect(sent(1)).toEqual([['a', 'a-v2', false]]);
  });

  it('writes nothing while an item is held back, and says why', async () => {
    itemOffs.set('b', 'Save or cancel the changes of the form first.');
    expect(await archiveItems([alpha, beta])).toEqual({ message: 'Nothing was changed. Save or cancel the changes of the form first.' });
    expect(updateItems).not.toHaveBeenCalled();
  });

  it('runs one command on an item at a time', async () => {
    const first = archiveItems([alpha]);
    expect(await archiveItems([alpha])).toEqual({ message: 'Nothing was changed. A change of this item is still on its way.' });
    await first;
    expect(updateItems).toHaveBeenCalledOnce();
  });
});

describe('unarchiveItem', () => {
  const answer = (item: object | null) => state.mockResolvedValue({ data: { item } });
  const old = { id: 'a', title: 'Alpha', etag: 'a-v7', archived: true };

  it('writes on the version the server has now, and Undo archives again', async () => {
    answer(old);
    const said = await unarchiveItem('a');
    expect(said.message).toBe('Unarchived “Alpha”.');
    expect(sent(0)).toEqual([['a', 'a-v7', false]]);
    expect((await said.undo!()).message).toBe('Archived “Alpha” again.');
    expect(sent(1)).toEqual([['a', 'a-v2', true]]);
  });

  it.each([
    [{ ...old, archived: false }, '“Alpha” is not archived any more.'],
    [null, '“Alpha” does not exist any more.']
  ])('writes nothing when somebody else was first (%#)', async (item, message) => {
    answer(item);
    expect(await unarchiveItem('a', 'Alpha')).toEqual({ message });
    expect(updateItems).not.toHaveBeenCalled();
  });
});

describe('the fixes of the Problems page', () => {
  it('write nothing on an item whose open form holds changes, and say why', async () => {
    itemOffs.set('a', 'Save or cancel the changes of the form first.');
    const said = { message: 'Nothing was changed. Save or cancel the changes of the form first.' };
    expect(await fixItem(alpha, { removeTags: ['x'] }, 'Removed.')).toEqual(said);
    expect(await removeLinks([{ row: alpha, patch: {}, back: {}, links: 1 }])).toEqual(said);
    expect(updateItems).not.toHaveBeenCalled();
  });

  it('name the item that changed on disk, and hold nothing afterwards', async () => {
    updateItems.mockRejectedValueOnce(refused('CONFLICT', 'etag mismatch'));
    expect(await removeLinks([{ row: alpha, patch: {}, back: {}, links: 1 }, { row: beta, patch: {}, back: {}, links: 1 }])).toEqual({ message: 'Nothing was changed. “Alpha” changed on disk. Try again.' });
    expect(commandsRunning.size).toBe(0);
  });

  it('give no advice to try again after a refused Undo', async () => {
    const said = await removeLinks([{ row: alpha, patch: {}, back: {}, links: 1 }]);
    updateItems.mockRejectedValueOnce(refused('CONFLICT', 'etag mismatch'));
    expect(await said.undo!()).toEqual({ message: 'Nothing was undone. “Alpha” changed since.' });
  });

  const both = () => [{ row: alpha, patch: {}, back: {}, links: 2 }, { row: beta, patch: {}, back: {}, links: 1 }];
  const half = () => new BatchError('b: permission denied', 'INTERNAL', [{ id: 'b', code: 'INTERNAL', message: 'permission denied' }], [{ id: 'a', etag: 'a-v2' }], []);

  it('say how many links went when a later write fails, and take those back', async () => {
    updateItems.mockRejectedValueOnce(half());
    const said = await removeLinks(both());
    expect(said.message).toBe('Removed 2 of 3 links. permission denied');
    expect(await said.undo!()).toEqual({ message: 'Restored 2 links.', undo: undefined });
    expect((updateItems.mock.calls[1]![0] as ItemChange[]).map(({ id, etag }) => [id, etag])).toEqual([['a', 'a-v2']]);
  });

  it('neither count nor take back a link that another file still declares', async () => {
    const stands = 'b is written, but removing its link from the other file failed';
    updateItems.mockRejectedValueOnce(
      new BatchError(stands, 'PARTIAL_WRITE', [{ id: 'b', code: 'PARTIAL_WRITE', message: stands }], [{ id: 'a', etag: 'a-v2' }, { id: 'b', etag: 'b-v2' }], [])
    );
    const said = await removeLinks(both());
    expect(said.message).toBe(`Removed 2 of 3 links. ${stands}`);
    expect((await said.undo!()).message).toBe('Restored 2 links.');
    expect((updateItems.mock.calls[1]![0] as ItemChange[]).map(({ id }) => id)).toEqual(['a']);
  });

  it('say how many links came back when the Undo fails half way', async () => {
    const said = await removeLinks(both());
    expect(said.message).toBe('Removed 3 links.');
    updateItems.mockRejectedValueOnce(half());
    expect(await said.undo!()).toEqual({ message: 'Restored 2 of 3 links. permission denied', undo: undefined });
  });
});

describe('moveItem among siblings', () => {
  const shown = () => true;
  const config = { statuses: ['todo', 'done'], priorities: ['normal'], types: ['epic', 'task'], defaultPriority: 'normal' };
  const item = (id: string, order: string, more: Partial<Row> = {}) => ({ id, title: id.toUpperCase(), status: 'todo', type: 'task', tags: [], parentId: 'p', order, etag: `${id}-v1`, ...more }) as unknown as Row;
  /** The server gives the item the order key that puts it there, and the live list takes it over. */
  const puts = (order: string) => async (id: string) => {
    const now = { ...(store.get(id) as Row), order, etag: `${id}-v2` };
    store.set(id, now);
    return now;
  };
  beforeEach(() => {
    store.clear();
    placeItem.mockReset();
    for (const row of [item('p', '', { parentId: null, type: 'epic', title: 'Plan' }), item('a', 'a'), item('b', 'b'), item('c', 'c'), item('x', 'a0', { status: 'done' })]) store.set(row.id, row);
  });

  it('names the new place in the parent, and Undo puts the item behind the sibling it followed, on the version of the move', async () => {
    placeItem.mockImplementationOnce(puts('0')).mockImplementationOnce(puts('b'));
    const said = await moveItem('b', { position: Placement.Up }, config, shown);
    expect(said.message).toBe('Moved “B” to place 1 of 3 with status todo in “Plan”.');
    expect(placeItem).toHaveBeenLastCalledWith('b', 'b-v1', 'UP', undefined);
    expect((await said.undo!()).message).toBe('Restored “B”.');
    expect(placeItem).toHaveBeenLastCalledWith('b', 'b-v2', 'AFTER', 'a');
  });

  it('counts the place from the ask: a sibling that got a key with it may reach the list later', async () => {
    store.set('b', item('b', ''));
    store.set('c', item('c', ''));
    placeItem.mockImplementationOnce(puts('b'));
    expect((await moveItem('c', { position: Placement.Up }, config, shown)).message).toBe('Moved “C” to place 2 of 3 with status todo in “Plan”.');
  });

  it('names no status where all siblings have the same one, and tells the view which siblings were passed', async () => {
    store.delete('x');
    placeItem.mockImplementationOnce(puts('0'));
    const shows = vi.fn(() => true);
    expect((await moveItem('c', { position: Placement.First }, config, shows)).message).toBe('Moved “C” to place 1 of 3 in “Plan”.');
    expect(shows).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }), [expect.objectContaining({ id: 'a' }), expect.objectContaining({ id: 'b' })]);
  });

  it('names no place once the group has other members than the ones it was asked in', async () => {
    placeItem.mockImplementationOnce(async (id: string) => {
      store.delete('a');
      return puts('0')(id);
    });
    expect((await moveItem('c', { position: Placement.Up }, config, shown)).message).toBe('Moved “C”.');
  });

  it('undoes the move of a first item with FIRST, and says where the view keeps its own order', async () => {
    placeItem.mockImplementation(puts('d'));
    const said = await moveItem('a', { position: Placement.Last }, config, () => false);
    expect(said.message).toBe('Moved “A” to place 3 of 3 with status todo in “Plan”. This view keeps its own order.');
    await said.undo!();
    expect(placeItem).toHaveBeenLastCalledWith('a', 'a-v2', 'FIRST', undefined);
  });

  it.each([
    [new ConflictError('etag'), 'Nothing was changed. “B” changed on disk. Try again.'],
    [refused('CONFLICT', 'etag', 'a'), 'Nothing was changed. “A” changed on disk. Try again.'],
    [new BatchError('x', 'CONFLICT', [{ id: 'b', code: 'CONFLICT', message: 'etag' }], [{ id: 'a', etag: 'a-v2' }], []), '“B” changed on disk. Try again.'],
    [new NoAnswerError(), 'No answer from the server. The change may have been saved.']
  ])('says why nothing moved, without Undo (%#)', async (error, message) => {
    placeItem.mockRejectedValue(error);
    expect(await moveItem('b', { position: Placement.Up }, config, shown)).toEqual({ message });
    expect(commandsRunning.size).toBe(0);
  });

  it('says that nothing was undone once the item changed', async () => {
    placeItem.mockImplementationOnce(puts('0'));
    const said = await moveItem('b', { position: Placement.Up }, config, shown);
    placeItem.mockRejectedValue(new ConflictError('etag'));
    expect(await said.undo!()).toEqual({ message: 'Nothing was undone. “B” changed since.' });
  });
});

it('holds an item until the list has the version its write left', async () => {
  let listed!: () => void;
  versioned.mockImplementationOnce(() => new Promise<void>((resolve) => (listed = resolve)));
  version.mockReturnValueOnce('a-v2');
  const done = holdUntilListed('a', async () => 'written');
  await vi.waitFor(() => expect(versioned).toHaveBeenCalledWith('a', 'a-v2'));
  expect(commandsRunning.has('a')).toBe(true);
  listed();
  expect(await done).toBe('written');
  expect(commandsRunning.size).toBe(0);
});

it('quotes no ID as the title of a parent that does not exist', () => {
  expect(movedOut('Login', 'Auth', 'demo-a')).toBe('Moved “Login” out of “Auth”.');
  expect(movedOut('Login', 'demo-x8', 'demo-x8')).toBe('Removed the parent of “Login”.');
});

it('asks before the Undo of a parent change whether the item takes a write now', async () => {
  store.clear();
  store.set('p', row('p', 'Plan')).set('b', { ...beta, parentId: 'p' });
  vi.mocked(writeItem).mockResolvedValueOnce({ before: beta, patch: { parent: '' }, version: 'b-v2' });
  const said = await moveItem('b', { parent: null }, { statuses: [], priorities: [], types: [], defaultPriority: '' }, () => true);
  itemOffs.set('b', 'Save or cancel the changes of the form first.');
  expect((await said.undo!()).message).toBe('Nothing was undone. Save or cancel the changes of the form first.');
});

describe('a write that landed in part', () => {
  const config = { statuses: ['todo'], priorities: ['normal'], types: ['task'], defaultPriority: 'normal' };
  const item = (id: string, order: string) => ({ id, title: id.toUpperCase(), status: 'todo', type: 'task', tags: [], parentId: null, order, etag: `${id}-v1` }) as unknown as Row;
  beforeEach(() => {
    store.clear();
    placeItem.mockReset();
    for (const row of [item('a', 'a'), item('b', 'b')]) store.set(row.id, row);
  });

  it.each([
    new PartialWriteError('b is written, but the index failed', 'server', 'b-v2'),
    refused('PARTIAL_WRITE', 'b is written, but the index failed', 'b')
  ])('never says that nothing changed (%#)', async (error) => {
    placeItem.mockRejectedValue(error);
    updateItems.mockRejectedValue(error);
    expect((await moveItem('b', { position: Placement.Up }, config, () => true)).message).toBe('b is written, but the index failed');
    expect((await archiveItems([beta])).message).toBe('b is written, but the index failed');
  });
});
