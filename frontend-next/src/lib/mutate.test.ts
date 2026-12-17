import { CombinedError, type Client } from 'urql';
import { describe, expect, it, vi } from 'vitest';
import { ChangeType, type ItemRowFragment } from '@/graphql/generated';
import { StaleError } from '@/lib/connection';
import { createLiveStore } from '@/lib/live-store';
import { ConflictError, WriteError, createMutator, saveDraft, type Mutator } from '@/lib/mutate';

const row = (title: string, etag: string): ItemRowFragment => ({
  id: 'x-1',
  slug: 'x-1',
  title,
  status: 'todo',
  type: 'task',
  priority: 'normal',
  tags: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  order: 'a0',
  etag,
  parentId: null,
  blockingIds: [],
  blockedByIds: []
});

type Reply = { data?: Record<string, ItemRowFragment>; error?: CombinedError };
const failure = (code: string, status = 200): CombinedError =>
  new CombinedError({ graphQLErrors: [{ message: `refused ${code}`, extensions: { code } }], response: { status } });

function setup(reply: Reply | ((vars: Record<string, unknown>) => Reply) = { data: { f: row('t', 'e2') } }) {
  const mutation = vi.fn((_doc: unknown, vars: Record<string, unknown>) => ({
    toPromise: async () => (typeof reply === 'function' ? reply(vars) : reply)
  }));
  const link = { assertWritable: vi.fn(), wrote: vi.fn() };
  const mutator = createMutator({ mutation } as unknown as Pick<Client, 'mutation'>, link);
  return { mutation, link, mutator };
}

/** One call per method of the mutator, so a new method without `ifMatch` has to be added here and shows up. */
const calls: Record<keyof Mutator, (m: Mutator, etag: string) => Promise<unknown>> = {
  updateItem: (m, etag) => m.updateItem('x-1', etag, { title: 'new' }),
  completeItem: (m, etag) => m.completeItem('x-1', etag, { summary: 'done', commit: 'HEAD' }),
  scrapItem: (m, etag) => m.scrapItem('x-1', etag, 'not needed'),
  setParent: (m, etag) => m.setParent('x-1', etag, 'x-2'),
  addBlocking: (m, etag) => m.addBlocking('x-1', etag, 'x-2'),
  removeBlocking: (m, etag) => m.removeBlocking('x-1', etag, 'x-2'),
  addBlockedBy: (m, etag) => m.addBlockedBy('x-1', etag, 'x-2'),
  removeBlockedBy: (m, etag) => m.removeBlockedBy('x-1', etag, 'x-2')
};

describe.each(Object.keys(calls) as (keyof Mutator)[])('%s', (name) => {
  it('sends the etag as ifMatch', async () => {
    const { mutation, mutator } = setup();
    await calls[name](mutator, 'e1');
    const vars = mutation.mock.calls[0][1] as { ifMatch?: string; input?: { ifMatch?: string } };
    expect(name === 'updateItem' ? vars.input?.ifMatch : vars.ifMatch).toBe('e1');
  });

  it('sends nothing without an etag', async () => {
    const { mutation, mutator } = setup();
    await expect(calls[name](mutator, '')).rejects.toThrow(TypeError);
    expect(mutation).not.toHaveBeenCalled();
  });

  it('sends nothing while the connection is stale', async () => {
    const { mutation, link, mutator } = setup();
    link.assertWritable.mockImplementation(() => {
      throw new StaleError();
    });
    await expect(calls[name](mutator, 'e1')).rejects.toBeInstanceOf(StaleError);
    expect(mutation).not.toHaveBeenCalled();
  });
});

describe('answers', () => {
  it('returns the row and reports an accepted write', async () => {
    const { link, mutator } = setup();
    expect((await mutator.updateItem('x-1', 'e1', {})).etag).toBe('e2');
    expect(link.wrote).toHaveBeenCalledWith(200);
  });

  it('surfaces an etag conflict once and does not retry', async () => {
    const { mutation, mutator } = setup({ error: failure('CONFLICT') });
    await expect(mutator.updateItem('x-1', 'e1', {})).rejects.toBeInstanceOf(ConflictError);
    expect(mutation).toHaveBeenCalledTimes(1);
  });

  it('keeps other server errors apart from a conflict', async () => {
    const { mutator } = setup({ error: failure('VALIDATION_ERROR') });
    await expect(mutator.updateItem('x-1', 'e1', {})).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(mutator.updateItem('x-1', 'e1', {})).rejects.toBeInstanceOf(WriteError);
  });

  it.each([401, 403])('reports a refusal with HTTP %i to the connection', async (status) => {
    const { link, mutator } = setup({ error: new CombinedError({ networkError: new Error('no'), response: { status } }) });
    await expect(mutator.updateItem('x-1', 'e1', {})).rejects.toBeInstanceOf(WriteError);
    expect(link.wrote).toHaveBeenCalledWith(status);
  });

  it('reports nothing when no response came', async () => {
    const { link, mutator } = setup({ error: new CombinedError({ networkError: new Error('offline') }) });
    await expect(mutator.updateItem('x-1', 'e1', {})).rejects.toBeInstanceOf(WriteError);
    expect(link.wrote).not.toHaveBeenCalled();
  });
});

describe('complete and scrap', () => {
  it('sends what was typed and nothing for an empty field', async () => {
    const { mutation, mutator } = setup();
    await mutator.completeItem('x-1', 'e1', { summary: '', commit: '' });
    await mutator.completeItem('x-1', 'e1', { summary: 'done', commit: 'HEAD' });
    await mutator.scrapItem('x-1', 'e1', 'not needed');
    expect(mutation.mock.calls.map((c) => c[1])).toEqual([
      { id: 'x-1', summary: null, commit: null, ifMatch: 'e1' },
      { id: 'x-1', summary: 'done', commit: 'HEAD', ifMatch: 'e1' },
      { id: 'x-1', reason: 'not needed', ifMatch: 'e1' }
    ]);
  });

  it('keeps the conflict apart from a refusal, as for every write', async () => {
    const { mutator } = setup({ error: failure('CONFLICT') });
    await expect(mutator.scrapItem('x-1', 'e1', 'r')).rejects.toBeInstanceOf(ConflictError);
    await expect(mutator.completeItem('x-1', 'e1', {})).rejects.toBeInstanceOf(ConflictError);
  });
});

describe('drafts', () => {
  const snapshot = (title: string, etag: string) => ({
    type: ChangeType.InitialSnapshot,
    itemId: '',
    items: [row(title, etag)]
  });

  function drafted() {
    const store = createLiveStore((run) => run());
    store.push(snapshot('t', 'e1'));
    store.beginDraft('x-1');
    store.editDraft('x-1', { title: 'mine' });
    return store;
  }

  it('a live event updates the row and leaves the draft alone', () => {
    const store = drafted();
    const draft = store.getDraft('x-1');
    store.push({ type: ChangeType.Updated, itemId: 'x-1', item: row('theirs', 'e2') });
    expect(store.getSnapshot().rows.get('x-1')).toMatchObject({ title: 'theirs', etag: 'e2' });
    expect(store.getDraft('x-1')).toBe(draft);
    expect(draft).toEqual({ id: 'x-1', baseEtag: 'e1', patch: { title: 'mine' } });
  });

  it('survives a new snapshot and the deletion of its item', () => {
    const store = drafted();
    store.push(snapshot('theirs', 'e3'));
    store.push({ type: ChangeType.Deleted, itemId: 'x-1' });
    expect(store.getDraft('x-1')).toMatchObject({ baseEtag: 'e1', patch: { title: 'mine' } });
  });

  it('a save after a live event fails with the conflict, keeps the draft and does not retry', async () => {
    const store = drafted();
    store.push({ type: ChangeType.Updated, itemId: 'x-1', item: row('theirs', 'e2') });
    // The server compares the etag as the real one does.
    const { mutation, mutator } = setup((vars) =>
      (vars.input as { ifMatch: string }).ifMatch === 'e2' ? { data: { f: row('mine', 'e3') } } : { error: failure('CONFLICT') }
    );
    await expect(saveDraft(mutator, store, 'x-1')).rejects.toBeInstanceOf(ConflictError);
    expect(mutation).toHaveBeenCalledTimes(1);
    expect(mutation.mock.calls[0][1]).toMatchObject({ input: { ifMatch: 'e1', title: 'mine' } });
    expect(store.getDraft('x-1')).toBeDefined();
  });

  it('a save drops the draft; an edit made while it ran stays and is based on the saved etag', async () => {
    const store = drafted();
    // The server compares the etag as the real one does: the first save moves the item from e1 to e2, the next one from e2 to e3.
    let current = 'e1';
    const { mutator } = setup((vars) => {
      if ((vars.input as { ifMatch: string }).ifMatch !== current) return { error: failure('CONFLICT') };
      current = current === 'e1' ? 'e2' : 'e3';
      return { data: { f: row('mine', current) } };
    });
    const first = saveDraft(mutator, store, 'x-1');
    store.editDraft('x-1', { priority: 'high' });
    await first;
    expect(store.getDraft('x-1')).toEqual({ id: 'x-1', baseEtag: 'e2', patch: { title: 'mine', priority: 'high' } });
    await saveDraft(mutator, store, 'x-1');
    expect(store.getDraft('x-1')).toBeUndefined();
  });

  it('starts no draft for an item that is not in the store', () => {
    expect(createLiveStore().beginDraft('nope')).toBeUndefined();
  });
});
