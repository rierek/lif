import { describe, expect, it, vi } from 'vitest';
import type { ItemWriter } from './item-write';
import type { Row } from './live-store';
import { NoAnswerError, PartialWriteError, WriteError } from './mutate';
import { undoWrite, writeItem } from './palette-write';

const row = { id: 'a', title: 'Alpha', status: 'todo', type: 'task', priority: '', parentId: null, order: '', tags: [], blockingIds: [], blockedByIds: [], etag: 'v1' } as unknown as Row;

function writer(save: () => Promise<void> = async () => {}, states: string[] = ['idle', 'idle']) {
  const fake = {
    view: vi.fn(() => ({ state: states.shift() ?? 'idle' })),
    pending: () => ({}),
    edit: vi.fn(),
    save: vi.fn(save),
    dismiss: vi.fn(),
    version: vi.fn(() => 'v2'),
    unsaved: vi.fn(() => false)
  };
  return fake as unknown as ItemWriter & typeof fake;
}

describe('palette write', () => {
  it('writes through the item writer and keeps what the item was', async () => {
    const w = writer();
    await expect(writeItem(w, row, { status: 'draft' })).resolves.toEqual({ before: row, patch: { status: 'draft' }, version: 'v2' });
    expect(w.edit).toHaveBeenCalledWith('a', { status: 'draft' });
  });

  it('says what the server said for a refused write and drops the change', async () => {
    const w = writer(async () => {
      throw new WriteError('A milestone has no parent.');
    });
    await expect(writeItem(w, row, { parent: 'b' })).resolves.toEqual({ message: 'Nothing was changed. A milestone has no parent.', again: false });
    expect(w.dismiss).toHaveBeenCalledWith('a');
  });

  it('shows the server message alone for a change that is written in part', async () => {
    const w = writer(async () => {
      throw new PartialWriteError('a is written, but renaming its file failed', 'a is written, but renaming its file failed', 'v2');
    });
    await expect(writeItem(w, row, { title: 'B' })).resolves.toEqual({ message: 'a is written, but renaming its file failed', again: false });
  });

  it('claims no failure when no answer came, and sends nothing again', async () => {
    const w = writer(async () => {
      throw new NoAnswerError();
    });
    await expect(writeItem(w, row, { status: 'draft' })).resolves.toEqual({ message: 'No answer from the server. The change may have been saved.', again: false });
    expect(w.save).toHaveBeenCalledOnce();
  });

  it('writes nothing over the unsaved changes of a form', async () => {
    const w = writer();
    w.unsaved.mockReturnValue(true);
    await expect(writeItem(w, row, { status: 'draft' })).resolves.toEqual({ message: 'Nothing was changed. Save or cancel the changes of the form first.', again: false });
    expect(w.edit).not.toHaveBeenCalled();
    expect(w.save).not.toHaveBeenCalled();
  });

  it('offers to apply again after a conflict', async () => {
    await expect(writeItem(writer(undefined, ['idle', 'conflict']), row, { status: 'draft' })).resolves.toMatchObject({ again: true });
  });

  it('undoes with the former values, but not once the item changed since', async () => {
    const done = { before: row, patch: { status: 'draft' }, version: 'v2' };
    const w = writer();
    await expect(undoWrite(w, done, { ...row, status: 'draft', etag: 'v2' })).resolves.toBe('Restored “Alpha”.');
    expect(w.edit).toHaveBeenCalledWith('a', { status: 'todo' });
    const moved = writer();
    moved.version.mockReturnValue('v3');
    await expect(undoWrite(moved, done, row)).resolves.toBe('Nothing was undone. “Alpha” changed since.');
    expect(moved.edit).not.toHaveBeenCalled();
  });
});

it('brings the hand order back with the former parent: the server drops it with a new one', async () => {
  const before = { ...row, parentId: 'p', order: 'm' };
  const w = writer();
  await undoWrite(w, { before, patch: { parent: 'q' }, version: 'v2' }, { ...before, parentId: 'q', order: '', etag: 'v2' });
  expect(w.edit).toHaveBeenCalledWith('a', { parent: 'p', order: 'm' });
});
