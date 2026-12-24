import { CombinedError, type Client } from 'urql';
import { describe, expect, it, vi } from 'vitest';
import type { ItemRowFragment } from '@/graphql/generated';
import { StaleError } from '@/lib/connection';
import { BatchError, ConflictError, NoAnswerError, WriteError, createMutator, raise, type Mutator } from '@/lib/mutate';
import { timedFetch } from '@/lib/write-fetch';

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
/** `createItem` takes no etag: it has its own test below. */
type Writes = Exclude<keyof Mutator, 'createItem'>;
const calls: Record<Writes, (m: Mutator, etag: string) => Promise<unknown>> = {
  updateItem: (m, etag) => m.updateItem('x-1', etag, { title: 'new' }),
  updateItems: (m, etag) => m.updateItems([{ id: 'x-1', etag, patch: { status: 'done' } }]),
  completeItem: (m, etag) => m.completeItem('x-1', etag, { summary: 'done', commit: 'HEAD' }),
  scrapItem: (m, etag) => m.scrapItem('x-1', etag, 'not needed'),
  setParent: (m, etag) => m.setParent('x-1', etag, 'x-2'),
  deleteItem: (m, etag) => m.deleteItem('x-1', etag),
  addBlocking: (m, etag) => m.addBlocking('x-1', etag, 'x-2'),
  removeBlocking: (m, etag) => m.removeBlocking('x-1', etag, 'x-2'),
  addBlockedBy: (m, etag) => m.addBlockedBy('x-1', etag, 'x-2'),
  removeBlockedBy: (m, etag) => m.removeBlockedBy('x-1', etag, 'x-2')
};

describe.each(Object.keys(calls) as Writes[])('%s', (name) => {
  it('sends the etag as ifMatch', async () => {
    const { mutation, mutator } = setup();
    await calls[name](mutator, 'e1');
    const vars = mutation.mock.calls[0][1] as { ifMatch?: string; input?: { ifMatch?: string }; changes?: { input: { ifMatch?: string } }[] };
    expect(name === 'updateItem' ? vars.input?.ifMatch : name === 'updateItems' ? vars.changes?.[0].input.ifMatch : vars.ifMatch).toBe('e1');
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

describe('createItem', () => {
  it('sends the input as it is and no ifMatch', async () => {
    const { mutation, mutator } = setup();
    await mutator.createItem({ title: 'New parent', type: 'epic' });
    expect(mutation.mock.calls[0][1]).toEqual({ input: { title: 'New parent', type: 'epic' } });
  });
});

describe('updateItems', () => {
  const changes = [
    { id: 'x-1', etag: 'e1', patch: { status: 'done' } },
    { id: 'x-2', etag: 'e2', patch: { addTags: ['a'] } }
  ];
  const batch = (extensions: Record<string, unknown>) =>
    new CombinedError({ graphQLErrors: [{ message: 'etag mismatch', extensions: { code: 'CONFLICT', ...extensions } }], response: { status: 200 } });

  it('sends one change per item, each with its own etag, and refuses one without', async () => {
    const { mutation, mutator } = setup();
    await mutator.updateItems(changes);
    expect(mutation.mock.calls[0][1]).toEqual({
      changes: [
        { id: 'x-1', input: { status: 'done', ifMatch: 'e1' } },
        { id: 'x-2', input: { addTags: ['a'], ifMatch: 'e2' } }
      ]
    });
    await expect(mutator.updateItems([changes[0], { ...changes[1], etag: '' }])).rejects.toThrow(TypeError);
    expect(mutation).toHaveBeenCalledTimes(1);
  });

  it('reports every refusal of a check, with nothing written', async () => {
    const failures = [{ id: 'x-2', code: 'CONFLICT', message: 'etag mismatch' }];
    const { mutator } = setup({ error: batch({ failures }) });
    const error = await mutator.updateItems(changes).catch((e) => e);
    expect(error).toBeInstanceOf(BatchError);
    expect(error).toMatchObject({ code: 'CONFLICT', failures, written: [], skipped: [] });
  });

  it('reports a stop midway: what was written, where it stopped, what was skipped', async () => {
    const failures = [{ id: 'x-2', code: 'FILE_ERROR', message: 'disk full' }];
    const written = [{ id: 'x-1', etag: 'n1' }];
    const { mutator } = setup({ error: batch({ code: 'FILE_ERROR', failures, written, skipped: ['x-3'] }) });
    await expect(mutator.updateItems(changes)).rejects.toMatchObject({ failures, written, skipped: ['x-3'] });
  });

  it('leaves an error without those lists to the single-write handling', async () => {
    const { mutator } = setup({ error: failure('CONFLICT') });
    await expect(mutator.updateItems(changes)).rejects.toBeInstanceOf(ConflictError);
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
});

describe('a write with a silent server', () => {
  it('ends its request after 30 s and says that it may have been saved', async () => {
    vi.useFakeTimers();
    const silent: typeof fetch = (_input, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason)));
    try {
      const failed = timedFetch(silent)('/api/graphql', {}).then(
        () => undefined,
        (error: Error) => error
      );
      await vi.advanceTimersByTimeAsync(29_999);
      let ended = false;
      void failed.then(() => (ended = true));
      await vi.advanceTimersByTimeAsync(0);
      expect(ended).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const networkError = await failed;
      const wrote = vi.fn();
      const answered = () => raise({ wrote }, new CombinedError({ networkError }));
      expect(answered).toThrow(NoAnswerError);
      expect(answered).toThrow('No answer from the server. The change may have been saved.');
      expect(wrote).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
