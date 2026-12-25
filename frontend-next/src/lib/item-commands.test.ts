import { beforeEach, describe, expect, it, vi } from 'vitest';
import { archiveItems, fixItem, removeLinks, unarchiveItem } from './item-commands';
import { commandsRunning, itemOffs } from './item-off';
import type { Row } from './live-store';
import { BatchError, NoAnswerError, type ItemChange } from './mutate';

const { updateItems, state } = vi.hoisted(() => ({ updateItems: vi.fn(), state: vi.fn() }));
vi.mock('./mutator', () => ({ mutator: { updateItems } }));
vi.mock('./client', () => ({ client: { query: () => ({ toPromise: state }) } }));
vi.mock('./use-item-write', () => ({ itemWriter: { version: () => undefined, view: () => ({ state: 'idle' }), unsaved: () => false } }));
vi.mock('./arrived', () => ({ arrived: async () => {}, departed: async () => {} }));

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

  it('say how many links came back when the Undo fails half way', async () => {
    const said = await removeLinks(both());
    expect(said.message).toBe('Removed 3 links.');
    updateItems.mockRejectedValueOnce(half());
    expect(await said.undo!()).toEqual({ message: 'Restored 2 of 3 links. permission denied', undo: undefined });
  });
});
