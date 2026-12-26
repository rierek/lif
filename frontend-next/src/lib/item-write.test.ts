import { describe, expect, it, vi } from 'vitest';
import { ChangeType, type ItemRowFragment } from '@/graphql/generated';
import { createDrafts } from '@/lib/drafts';
import { mergePatch } from '@/lib/patch-merge';
import { applyPatch, createItemWriter, differences, settledBy } from '@/lib/item-write';
import { createLiveStore } from '@/lib/live-store';
import { ConflictError, type Mutator, PartialWriteError, WriteError } from '@/lib/mutate';

const row = (over: Partial<ItemRowFragment> = {}): ItemRowFragment => ({
  id: 'x-1',
  slug: 'x-1',
  title: 't',
  status: 'todo',
  type: 'task',
  priority: 'normal',
  tags: ['a'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  order: 'a0',
  etag: 'e1',
  parentId: null,
  blockingIds: [],
  blockedByIds: [],
  archived: false,
  ...over
});

describe('mergePatch', () => {
  it('lets the later scalar win and keeps the rest', () => {
    expect(mergePatch({ title: 'a', status: 'todo' }, { title: 'b', priority: 'high' })).toEqual({ title: 'b', status: 'todo', priority: 'high' });
  });
  it('adds up tag lists', () => {
    expect(mergePatch({ addTags: ['a'], removeTags: ['x'] }, { addTags: ['b'], removeTags: ['y'] })).toEqual({
      addTags: ['a', 'b'],
      removeTags: ['x', 'y']
    });
  });
  it('leaves a tag that was added and then removed in neither list, and the same the other way round', () => {
    expect(mergePatch({ addTags: ['a', 'k'] }, { removeTags: ['a'] })).toEqual({ addTags: ['k'] });
    expect(mergePatch({ removeTags: ['a'] }, { addTags: ['a'] })).toEqual({});
  });
});

describe('applyPatch, settledBy, differences', () => {
  it('shows the row after the write', () => {
    const after = applyPatch(row(), { status: 'done', priority: null, addTags: ['b'], removeTags: ['a'], parent: 'p-1' });
    expect(after).toMatchObject({ status: 'done', priority: '', tags: ['b'], parentId: 'p-1' });
  });
  it('is settled when the row holds every value', () => {
    expect(settledBy(row({ status: 'done' }), { status: 'done', addTags: ['a'] })).toBe(true);
    expect(settledBy(row(), { status: 'done' })).toBe(false);
    expect(settledBy(row(), { removeTags: ['a'] })).toBe(false);
    expect(settledBy(row(), { body: 'x' })).toBe(false);
  });
  it('lists the changed fields with disk and pending value', () => {
    expect(differences(row(), { title: 'mine', status: 'todo', addTags: ['b'] })).toEqual([
      { field: 'title', disk: 't', pending: 'mine' },
      { field: 'tags', disk: 'a', pending: 'a, b' }
    ]);
  });
});

/** A fake server: one current etag per item, `ifMatch` compared like the real one, writes settle when the test says so. */
function setup() {
  const queue: (() => void)[] = [];
  const store = createLiveStore((run) => queue.push(run));
  const flush = () => queue.splice(0).forEach((run) => run());
  store.push({ type: ChangeType.InitialSnapshot, itemId: '', items: [row()] });

  let current = row();
  let version = 1;
  const pending: { etag: string; patch: object; resolve: (r: ItemRowFragment) => void; reject: (e: Error) => void }[] = [];
  const updateItem = vi.fn((_id: string, etag: string, patch: object) => {
    // The lib of this project has no Promise.withResolvers yet.
    return new Promise<ItemRowFragment>((resolve, reject) => pending.push({ etag, patch, resolve, reject }));
  });
  const mutator = { updateItem } as unknown as Mutator;
  const drafts = createDrafts(store);
  const writer = createItemWriter({ store, mutator, drafts });

  /** Answers the oldest write the way the server does. */
  function answer(): void {
    const call = pending.shift()!;
    if (call.etag !== current.etag) return call.reject(new ConflictError('etag mismatch'));
    current = applyPatch({ ...current, etag: `e${++version}` }, call.patch);
    call.resolve(current);
  }
  /** Refuses the oldest write. */
  function refuse(): void {
    pending.shift()!.reject(new Error('refused'));
  }
  /** The server's file changes outside the UI; its live event reaches the store. */
  function foreign(over: Partial<ItemRowFragment>, etag = `e${++version}`): void {
    current = { ...current, ...over, etag };
    store.push({ type: ChangeType.Updated, itemId: 'x-1', item: current });
    flush();
  }
  /** The live event of what the server holds now. */
  function live(): void {
    store.push({ type: ChangeType.Updated, itemId: 'x-1', item: current });
    flush();
  }
  /** Writes the oldest write and fails a later step, as a link that could not be removed from another file does. */
  function answerInPart(): void {
    const call = pending.shift()!;
    current = applyPatch({ ...current, etag: `e${++version}` }, call.patch);
    call.reject(new PartialWriteError('written, but a link stays', 'written, but a link stays', current.etag));
  }
  return { store, drafts, writer, updateItem, answer, answerInPart, refuse, foreign, live, flush };
}

describe('a removed link that only the other file declares', () => {
  const declaring = () => {
    const t = setup();
    const other = (blockedByIds: string[]) => {
      t.store.push({ type: ChangeType.Updated, itemId: 'x-2', item: row({ id: 'x-2', etag: `o${blockedByIds.length}`, blockedByIds }) });
      t.flush();
    };
    other(['x-1']);
    t.writer.edit('x-1', { removeBlocking: ['x-2'] });
    return { ...t, other };
  };

  it('is unsaved, and a change of the own file on disk is a conflict that names it', () => {
    const t = declaring();
    t.writer.subscribe(() => {});
    expect(t.writer.unsaved('x-1')).toBe(true);
    t.foreign({ title: 'theirs' });
    expect(t.writer.view('x-1')).toEqual({ state: 'conflict', differences: [{ field: 'blocking', disk: 'x-2', pending: '' }] });
  });

  it('is done once the other file drops it', () => {
    const t = declaring();
    t.other([]);
    expect(t.writer.unsaved('x-1')).toBe(false);
  });
});

describe('writer', () => {
  it('sends the draft with the base etag and reports saving, then idle', async () => {
    const t = setup();
    const done = t.writer.write('x-1', { status: 'done' });
    expect(t.updateItem).toHaveBeenCalledWith('x-1', 'e1', { status: 'done' });
    expect(t.writer.view('x-1')).toEqual({ state: 'saving' });
    t.answer();
    await done;
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    expect(t.drafts.get('x-1')).toBeUndefined();
  });

  it('keeps showing the written value until the row has caught up, and calls that no conflict', async () => {
    const t = setup();
    const done = t.writer.write('x-1', { status: 'done' });
    t.answer();
    await done;
    expect(t.writer.pending('x-1')).toEqual({ status: 'done' });
    t.live();
    expect(t.writer.pending('x-1')).toEqual({});
  });

  it('calls a change unsaved until the server holds it, also while the row has not caught up', async () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'typed' });
    expect(t.writer.unsaved('x-1')).toBe(true);
    const done = t.writer.save('x-1');
    expect(t.writer.unsaved('x-1')).toBe(true);
    t.answer();
    await done;
    expect(t.writer.unsaved('x-1')).toBe(false);
    // Back to the old title before the live event: that is a change against what the server holds now.
    t.writer.edit('x-1', { title: 't' });
    expect(t.writer.unsaved('x-1')).toBe(true);
  });

  it('sends a second change before the live event of the first on the etag the first returned', async () => {
    const t = setup();
    const first = t.writer.write('x-1', { priority: '' });
    t.answer();
    await first;
    const second = t.writer.write('x-1', { priority: 'low' });
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { priority: 'low' });
    t.answer();
    await second;
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    t.live();
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('sends one write at a time and the waiting edit with the etag the server returned', async () => {
    const t = setup();
    const first = t.writer.write('x-1', { status: 'done' });
    void t.writer.write('x-1', { priority: 'high' });
    void t.writer.write('x-1', { title: 'mine' });
    expect(t.updateItem).toHaveBeenCalledTimes(1);
    t.answer();
    await vi.waitFor(() => expect(t.updateItem).toHaveBeenCalledTimes(2));
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { priority: 'high', title: 'mine' });
    t.answer();
    await first;
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('does not merge an edit made in flight into the part the server already holds', async () => {
    const t = setup();
    const first = t.writer.write('x-1', { addTags: ['b'] });
    void t.writer.write('x-1', { removeTags: ['b'] });
    t.answer();
    await vi.waitFor(() => expect(t.updateItem).toHaveBeenCalledTimes(2));
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { removeTags: ['b'] });
    t.answer();
    await first;
    expect(t.drafts.get('x-1')).toBeUndefined();
  });

  it('starts a new edit from the row on screen once the draft held no change', async () => {
    const t = setup();
    t.writer.edit('x-1', { addTags: ['b'] });
    t.writer.edit('x-1', { removeTags: ['b'] }); // cancels: an empty draft on e1
    t.foreign({ title: 'theirs' });
    t.writer.edit('x-1', { status: 'done' });
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('does not report a conflict while a write is in flight, also when a live event with a new etag arrives first', async () => {
    const t = setup();
    const done = t.writer.write('x-1', { status: 'done' });
    t.foreign({ title: 'theirs' });
    expect(t.writer.view('x-1')).toEqual({ state: 'saving' });
    t.answer(); // the server refuses: the file moved on
    await done;
    expect(t.writer.view('x-1').state).toBe('conflict');
  });

  it('reports a conflict when the stored etag moves away from the draft, unless the row already holds the change', () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'mine' });
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' }); // pending, nothing foreign yet
    t.foreign({ title: 'theirs' });
    expect(t.writer.view('x-1')).toEqual({ state: 'conflict', differences: [{ field: 'title', disk: 'theirs', pending: 'mine' }] });
    t.foreign({ title: 'mine' });
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('drops a draft the stored row already satisfies once the store notifies', () => {
    const t = setup();
    const seen = vi.fn();
    t.writer.subscribe(seen);
    t.writer.edit('x-1', { title: 'mine' });
    t.foreign({ title: 'mine' });
    expect(t.drafts.get('x-1')).toBeUndefined();
  });

  it('keeps the draft on a CONFLICT answer; keepMine sends it on the stored etag; reload drops it', async () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'mine' });
    t.foreign({ status: 'done' });
    const refused = t.writer.save('x-1');
    t.answer(); // sent with e1, the server is on e2
    await refused;
    expect(t.writer.view('x-1').state).toBe('conflict');
    expect(t.drafts.get('x-1')).toBeDefined();

    const kept = t.writer.keepMine('x-1');
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { title: 'mine' });
    t.answer();
    await kept;
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });

    t.writer.edit('x-1', { title: 'again' });
    t.foreign({ priority: 'low' });
    t.writer.reload('x-1');
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    expect(t.drafts.get('x-1')).toBeUndefined();
  });

  it('save does nothing while the conflict stands', async () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'mine' });
    t.foreign({ status: 'done' });
    const refused = t.writer.save('x-1');
    t.answer();
    await refused;
    await t.writer.save('x-1');
    expect(t.updateItem).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft on another error when asked to and rejects with it; the next save sends it again', async () => {
    const t = setup();
    t.updateItem.mockRejectedValueOnce(new WriteError('title is too long'));
    t.writer.edit('x-1', { title: 'mine' });
    await expect(t.writer.save('x-1', { keepOnRefusal: true })).rejects.toThrow('title is too long');
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    expect(t.drafts.get('x-1')?.patch).toEqual({ title: 'mine' });
    const again = t.writer.save('x-1', { keepOnRefusal: true });
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', expect.any(String), { title: 'mine' });
    t.answer();
    await again;
  });

  it.each([
    ['a conflict', new ConflictError('etag mismatch')],
    ['a refusal', new WriteError('not allowed')]
  ])('drops the change on %s when asked to, rejects with it and leaves nothing to show', async (_, error) => {
    const t = setup();
    t.updateItem.mockRejectedValueOnce(error);
    t.writer.edit('x-1', { body: 'ticked' });
    await expect(t.writer.save('x-1', { dropOnFailure: true })).rejects.toBe(error);
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    expect(t.drafts.get('x-1')).toBeUndefined();
    expect(t.writer.pending('x-1')).toEqual({});
  });

  it('does not hand the failure of the edit waiting behind to the caller who asked to drop', async () => {
    const t = setup();
    t.writer.edit('x-1', { body: 'ticked' });
    const tick = t.writer.save('x-1', { dropOnFailure: true });
    void t.writer.write('x-1', { status: 'done' });
    t.updateItem.mockRejectedValueOnce(new WriteError('no such status'));
    t.answer();
    await expect(tick).resolves.toBe('e2');
    await vi.waitFor(() => expect(t.writer.view('x-1')).toEqual({ state: 'failed', message: 'no such status' }));
  });

  it('drops only its own change when refused: a status clicked meanwhile is still sent, a typed title stays typed', async () => {
    const t = setup();
    t.writer.edit('x-1', { body: 'ticked' });
    const tick = t.writer.save('x-1', { dropOnFailure: true });
    void t.writer.write('x-1', { status: 'done' });
    t.writer.edit('x-1', { title: 'typed' });
    t.refuse();
    await expect(tick).rejects.toThrow('refused');
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e1', { status: 'done' });
    t.refuse(); // the status too: the typed title is not taken with it
    await vi.waitFor(() => expect(t.writer.view('x-1')).toEqual({ state: 'failed', message: 'refused' }));
    expect(t.drafts.get('x-1')?.patch).toEqual({ title: 'typed' });
  });

  it('sends a click behind a taken tick alone and keeps what was typed', async () => {
    const t = setup();
    t.writer.edit('x-1', { body: 'ticked' });
    const tick = t.writer.save('x-1', { dropOnFailure: true });
    void t.writer.write('x-1', { status: 'done' });
    t.writer.edit('x-1', { title: 'typed' });
    t.answer();
    await expect(tick).resolves.toBe('e2');
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { status: 'done' });
    t.answer();
    await vi.waitFor(() => expect(t.drafts.get('x-1')).toMatchObject({ baseEtag: 'e3', patch: { title: 'typed' } }));
  });

  it('counts a running tick as nothing unsaved, and dismiss leaves it running', async () => {
    const t = setup();
    t.writer.edit('x-1', { body: 'ticked' });
    const tick = t.writer.save('x-1', { dropOnFailure: true });
    expect(t.writer.unsaved('x-1')).toBe(false);
    void t.writer.write('x-1', { status: 'done' });
    expect(t.writer.unsaved('x-1')).toBe(false);
    t.writer.edit('x-1', { title: 'typed' });
    expect(t.writer.unsaved('x-1')).toBe(true);
    t.writer.dismiss('x-1');
    expect(t.writer.unsaved('x-1')).toBe(false);
    expect(t.writer.pending('x-1')).toEqual({ body: 'ticked', status: 'done' });
    t.answer();
    await tick;
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { status: 'done' });
  });

  it('drops the draft on another error and says why until the next edit or dismiss', async () => {
    const t = setup();
    t.updateItem.mockRejectedValueOnce(new WriteError('no such status'));
    await t.writer.write('x-1', { status: 'nope' });
    expect(t.writer.view('x-1')).toEqual({ state: 'failed', message: 'no such status' });
    expect(t.drafts.get('x-1')).toBeUndefined();
    t.writer.edit('x-1', { title: 'next' });
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    t.updateItem.mockRejectedValueOnce(new WriteError('again'));
    await t.writer.save('x-1');
    t.writer.dismiss('x-1');
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('does not keep a value over a foreign change that reached the store before the answer of our write', async () => {
    const t = setup();
    const done = t.writer.write('x-1', { status: 'done' });
    t.answer();
    t.foreign({ title: 'foreign' }); // its live event comes before the promise of our write continues
    await done;
    expect(t.writer.pending('x-1')).toEqual({});
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('keeps the value of a queued write when the live event of the write before it arrives while it is in flight', async () => {
    const t = setup();
    const first = t.writer.write('x-1', { status: 'done' });
    const second = t.writer.write('x-1', { priority: 'high' }); // queued behind the first
    t.answer();
    await vi.waitFor(() => expect(t.updateItem).toHaveBeenCalledTimes(2));
    t.live(); // the live event of the first write, the second is in flight
    t.answer();
    await Promise.all([first, second]);
    expect(t.writer.pending('x-1')).toEqual({ priority: 'high' });
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    const third = t.writer.write('x-1', { title: 'mine' });
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e3', { title: 'mine' });
    t.answer();
    await third;
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('drop takes only the given keys out of the draft and out of what waits behind the write in flight', async () => {
    const t = setup();
    const first = t.writer.write('x-1', { status: 'done' });
    void t.writer.write('x-1', { priority: 'high' });
    t.writer.edit('x-1', { title: 'typed' });
    t.writer.drop('x-1', ['title']);
    expect(t.writer.pending('x-1')).toEqual({ status: 'done', priority: 'high' });
    t.answer();
    await vi.waitFor(() => expect(t.updateItem).toHaveBeenCalledTimes(2));
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { priority: 'high' });
    t.answer();
    await first;
    expect(t.drafts.get('x-1')).toBeUndefined();
  });

  it('drop of the only key removes the draft; during a conflict the other changes stay and the conflict with them', () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'typed' });
    t.writer.drop('x-1', ['title']);
    expect(t.drafts.get('x-1')).toBeUndefined();
    t.writer.edit('x-1', { status: 'done' });
    t.writer.edit('x-1', { title: 'typed' });
    t.foreign({ status: 'draft' });
    expect(t.writer.view('x-1').state).toBe('conflict');
    t.writer.drop('x-1', ['title']);
    expect(t.drafts.get('x-1')?.patch).toEqual({ status: 'done' });
    expect(t.writer.view('x-1').state).toBe('conflict');
  });

  it('reports gone with the pending patch when the item leaves the store; dismiss drops it', () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'mine' });
    t.store.push({ type: ChangeType.Deleted, itemId: 'x-1' });
    t.flush();
    expect(t.writer.view('x-1')).toEqual({ state: 'gone', patch: { title: 'mine' } });
    t.writer.dismiss('x-1');
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('keeps both of two changed extra keys; a set and a removal of one key cancel each other', () => {
    const t = setup();
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'a' }] });
    t.writer.edit('x-1', { setExtra: [{ key: 'owner', value: 'b' }] });
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'c' }] });
    expect(t.drafts.get('x-1')?.patch).toEqual({ setExtra: [{ key: 'goal', value: 'c' }, { key: 'owner', value: 'b' }] });
    t.writer.edit('x-1', { unsetExtra: ['goal'] });
    expect(t.drafts.get('x-1')?.patch).toEqual({ setExtra: [{ key: 'owner', value: 'b' }], unsetExtra: ['goal'] });
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'd' }] });
    expect(t.drafts.get('x-1')?.patch).toEqual({ setExtra: [{ key: 'owner', value: 'b' }, { key: 'goal', value: 'd' }] });
    t.writer.forgetExtra('x-1', 'goal');
    t.writer.forgetExtra('x-1', 'owner');
    expect(t.drafts.get('x-1')).toBeUndefined();
  });

  it('does not drop a draft of extra keys alone on a change from outside: it is a conflict', () => {
    const t = setup();
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'mine' }] });
    t.foreign({ title: 'theirs' });
    expect(t.writer.view('x-1')).toEqual({ state: 'conflict', differences: [] });
    expect(t.writer.unsaved('x-1')).toBe(true);
    expect(t.drafts.get('x-1')?.patch).toEqual({ setExtra: [{ key: 'goal', value: 'mine' }] });
  });

  it('knows which extra keys data read before its own writes lacks', async () => {
    const t = setup();
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'one' }] });
    const first = t.writer.save('x-1');
    t.answer();
    await first;
    t.live();
    t.writer.edit('x-1', { unsetExtra: ['owner'] });
    const second = t.writer.save('x-1');
    t.answer();
    await second;
    t.live();
    const both = { setExtra: [{ key: 'goal', value: 'one' }], unsetExtra: ['owner'] };
    expect(t.writer.missingExtra('x-1', 'e1')).toEqual(both);
    expect(t.writer.missingExtra('x-1', 'e2')).toEqual(both);
    expect(t.writer.missingExtra('x-1', 'e3')).toEqual({});
  });

  it('adds no extra key of its own writes to data of a version the file was put back to', async () => {
    const t = setup();
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'beta' }] });
    const write = t.writer.save('x-1');
    t.answer();
    await write;
    // The row has not caught up: the data of the old version lacks the write.
    expect(t.writer.missingExtra('x-1', 'e1')).toEqual({ setExtra: [{ key: 'goal', value: 'beta' }] });
    t.live();
    t.foreign({ etag: 'e1' }, 'e1'); // git checkout: the earlier bytes, the earlier version
    expect(t.writer.missingExtra('x-1', 'e1')).toEqual({});
  });

  it('keeps the value a write in flight holds when the person takes the key back', async () => {
    const t = setup();
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'sent' }] });
    const write = t.writer.save('x-1');
    expect(t.writer.sendingExtra('x-1', 'goal')).toBe('sent');
    t.writer.edit('x-1', { setExtra: [{ key: 'goal', value: 'sent, more' }] });
    t.writer.forgetExtra('x-1', 'goal');
    expect(t.drafts.get('x-1')?.patch).toEqual({ setExtra: [{ key: 'goal', value: 'sent' }] });
    t.answer();
    await write;
    expect(t.drafts.get('x-1')).toBeUndefined();
    expect(t.updateItem).toHaveBeenCalledTimes(1);
  });

  it('holds a left item until the whole save job has ended, not only while its update is in flight', async () => {
    const t = setup();
    const left = { state: 'saving', left: true };
    // The job creates a parent first: no update is in flight yet when the person leaves.
    const release = t.writer.job('x-1');
    t.writer.abandon('x-1');
    expect(t.writer.view('x-1')).toEqual(left);
    const done = t.writer.write('x-1', { status: 'done' });
    expect(t.writer.view('x-1')).toEqual(left);
    t.answer();
    await done;
    expect(t.writer.view('x-1')).toEqual(left);
    release();
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('sends a save of the form after the write in flight, on the version that one made', async () => {
    const t = setup();
    const pick = t.writer.write('x-1', { status: 'done' });
    t.writer.edit('x-1', { title: 'typed' });
    const form = t.writer.save('x-1', { keepOnRefusal: true });
    t.answer();
    await pick;
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e2', { title: 'typed' });
    t.answer();
    await expect(form).resolves.toBe('e3');
  });

  it('keeps the change of the form when the write before it is refused, and sends it only when asked again', async () => {
    const t = setup();
    const pick = t.writer.write('x-1', { status: 'done' });
    t.writer.edit('x-1', { title: 'typed' });
    const form = t.writer.save('x-1', { keepOnRefusal: true });
    t.refuse();
    await pick;
    await expect(form).resolves.toBeUndefined();
    expect(t.updateItem).toHaveBeenCalledTimes(1);
    expect(t.drafts.get('x-1')?.patch).toEqual({ title: 'typed' });
    expect(t.writer.view('x-1').state).toBe('failed');
    const again = t.writer.save('x-1', { keepOnRefusal: true });
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', 'e1', { title: 'typed' });
    t.answer();
    await expect(again).resolves.toBe('e2');
  });

  it('takes only its own change with a refused write, not what was typed meanwhile', async () => {
    const t = setup();
    const pick = t.writer.write('x-1', { status: 'done' });
    t.writer.edit('x-1', { title: 'typed' });
    t.refuse();
    await pick;
    expect(t.drafts.get('x-1')?.patch).toEqual({ title: 'typed' });
    expect(t.writer.view('x-1').state).toBe('failed');
  });

  it('returns the same view object while nothing changed', () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'mine' });
    t.foreign({ title: 'theirs' });
    expect(t.writer.view('x-1')).toBe(t.writer.view('x-1'));
  });
});

describe('a write that is done while a later step failed', () => {
  it('settles the draft, says so, and takes its own live event for no conflict', async () => {
    const t = setup();
    const done = t.writer.write('x-1', { title: 'new' });
    t.answerInPart();
    await done;
    expect(t.writer.view('x-1')).toEqual({ state: 'failed', message: 'written, but a link stays', inPart: true });
    expect(t.writer.unsaved('x-1')).toBe(false);
    t.live();
    t.writer.dismiss('x-1');
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
  });

  it('keeps the refusal of a change queued behind it', async () => {
    const t = setup();
    const done = t.writer.write('x-1', { title: 'new' });
    void t.writer.write('x-1', { title: 'newer' });
    t.answerInPart();
    await vi.waitFor(() => expect(t.updateItem).toHaveBeenCalledTimes(2));
    t.refuse();
    await done;
    expect(t.writer.view('x-1')).toEqual({ state: 'failed', message: 'refused' });
  });

  it('rejects for a form that keeps its draft, with nothing left unsaved and the next write on the new etag', async () => {
    const t = setup();
    t.writer.edit('x-1', { title: 'new' });
    const done = t.writer.save('x-1', { keepOnRefusal: true });
    t.answerInPart();
    await expect(done).rejects.toBeInstanceOf(PartialWriteError);
    expect(t.writer.unsaved('x-1')).toBe(false);
    expect(t.writer.view('x-1')).toEqual({ state: 'idle' });
    const version = t.writer.version('x-1');
    void t.writer.write('x-1', { title: 'again' });
    expect(t.updateItem).toHaveBeenLastCalledWith('x-1', version, { title: 'again' });
  });
});
