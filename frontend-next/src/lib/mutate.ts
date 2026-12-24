import type { Client, CombinedError, TypedDocumentNode } from 'urql';
import {
  AddBlockedByDocument,
  AddBlockingDocument,
  CompleteItemDocument,
  CreateItemDocument,
  DeleteItemDocument,
  RemoveBlockedByDocument,
  RemoveBlockingDocument,
  ScrapItemDocument,
  SetParentDocument,
  SetViewsDocument,
  UpdateItemDocument,
  UpdateItemsDocument,
  type ItemRowFragment,
  type SavedViewsAllFragment
} from '@/graphql/writes/generated';
import type { Connection } from '@/lib/connection';
import type { ItemPatch } from '@/lib/live-store';

/** The server refused a write because the item changed since the etag was read (`extensions.code` CONFLICT). Never retried. */
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** Any other refused or failed write. `code` is the server's `extensions.code` (VALIDATION_ERROR, POLICY_VIOLATION, ...). */
export class WriteError extends Error {
  constructor(
    message: string,
    readonly code?: string
  ) {
    super(message);
    this.name = 'WriteError';
  }
}

/** No answer came back (the connection broke, or something on the way failed): the server may have done the write. */
export class LostAnswerError extends WriteError {
  constructor(message: string) {
    super(message);
    this.name = 'LostAnswerError';
  }
}

/** One refused or failed change of `updateItems`: `id` is the ID as sent. */
export interface BatchFailure {
  id: string;
  code: string;
  message: string;
}

/**
 * `updateItems` failed. After a check nothing was written and `written` is empty; after a failed write `written` holds the items
 * written (with the etag each now has) and `skipped` the IDs not tried.
 */
export class BatchError extends WriteError {
  constructor(
    message: string,
    code: string | undefined,
    readonly failures: readonly BatchFailure[],
    readonly written: readonly { id: string; etag: string }[],
    readonly skipped: readonly string[]
  ) {
    super(message, code);
    this.name = 'BatchError';
  }
}

/** One item of `updateItems`: the patch is based on the row with `etag`. */
export interface ItemChange {
  id: string;
  etag: string;
  patch: ItemPatch;
}

/**
 * The item writes of the UI. Every method takes the etag of the row the change is based on and sends it as `ifMatch`.
 * `createItem` takes no `ifMatch`: a new item has no file to compare. The UI creates only a parent for the bulk bar.
 */
export interface Mutator {
  updateItem(id: string, etag: string, patch: ItemPatch): Promise<ItemRowFragment>;
  /** Creates an item. `title` and `type` are all the bar sends; the server sets the rest. */
  createItem(input: { title: string; type: string }): Promise<ItemRowFragment>;
  /** Several items in one call. A refusal writes nothing; a failed write stops the rest. Both fail with a `BatchError`. */
  updateItems(changes: readonly ItemChange[]): Promise<ItemRowFragment[]>;
  /** Completes the item; the server writes the status and the summary section. `commit` is a git ref, empty for none. */
  completeItem(id: string, etag: string, text: { summary?: string; commit?: string }): Promise<ItemRowFragment>;
  /** Scraps the item; the server writes the status and the reason section. */
  scrapItem(id: string, etag: string, reason: string): Promise<ItemRowFragment>;
  /** Moves the item into the trash. The server fails with a conflict when `etag` is not the item file's. */
  deleteItem(id: string, etag: string): Promise<void>;
  setParent(id: string, etag: string, parentId: string | null): Promise<ItemRowFragment>;
  addBlocking(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  removeBlocking(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  addBlockedBy(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  removeBlockedBy(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  /** Replaces the saved views of the project; `version` is that of the set the change is based on. */
  setViews(version: string, views: SavedViewsAllFragment['views'], home: string | null): Promise<SavedViewsAllFragment>;
}

type Link = Pick<Connection, 'assertWritable' | 'wrote'>;

/** Reports the answer of a write to the connection state and throws the error of a refused or failed one. */
export function raise(link: Pick<Connection, 'wrote'>, error: CombinedError | undefined): void {
  // A response of any kind tells the status; a failed connection says nothing about permission.
  const status: number | undefined = error ? error.response?.status : 200;
  if (status !== undefined) link.wrote(status);
  if (!error) return;
  // A 4xx is a plain refusal; any other failure without a GraphQL answer leaves open what the server did.
  if (error.networkError && !(status !== undefined && status >= 400 && status < 500)) throw new LostAnswerError(error.message);
  const first = error.graphQLErrors[0];
  const code = first?.extensions?.code;
  const batch = batchOf(first?.extensions);
  if (batch) throw new BatchError(first.message, typeof code === 'string' ? code : undefined, ...batch);
  if (code === 'CONFLICT') throw new ConflictError(first.message);
  throw new WriteError(first?.message ?? error.message, typeof code === 'string' ? code : undefined);
}

/** The lists `updateItems` puts into `extensions`, or `undefined` for any other error. */
function batchOf(extensions: Record<string, unknown> | undefined): [BatchFailure[], { id: string; etag: string }[], string[]] | undefined {
  if (!Array.isArray(extensions?.failures)) return undefined;
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  return [list(extensions.failures), list(extensions.written), list(extensions.skipped)];
}

export function createMutator(client: Pick<Client, 'mutation'>, link: Link): Mutator {
  async function send<Data extends Record<string, unknown>, Vars extends object>(
    document: TypedDocumentNode<Data, Vars>,
    etag: string | readonly string[],
    variables: Vars
  ): Promise<Data[keyof Data]> {
    if ([etag].flat().some((e) => !e)) throw new TypeError('a write needs the etag of the item');
    link.assertWritable();
    const result = await client.mutation(document, variables).toPromise();
    raise(link, result.error);
    return Object.values(result.data as Data)[0] as Data[keyof Data];
  }

  return {
    setViews: (version, views, home) => send(SetViewsDocument, version, { views, home, ifMatch: version }),
    updateItem: (id, etag, patch) => send(UpdateItemDocument, etag, { id, input: { ...patch, ifMatch: etag } }),
    createItem: (input) => send(CreateItemDocument, [], { input }),
    updateItems: (changes) =>
      send(
        UpdateItemsDocument,
        changes.map((change) => change.etag),
        { changes: changes.map(({ id, etag, patch }) => ({ id, input: { ...patch, ifMatch: etag } })) }
      ),
    completeItem: (id, etag, { summary, commit }) =>
      send(CompleteItemDocument, etag, { id, summary: summary || null, commit: commit || null, ifMatch: etag }),
    scrapItem: (id, etag, reason) => send(ScrapItemDocument, etag, { id, reason, ifMatch: etag }),
    deleteItem: async (id, etag) => void (await send(DeleteItemDocument, etag, { id, ifMatch: etag })),
    setParent: (id, etag, parentId) => send(SetParentDocument, etag, { id, parentId, ifMatch: etag }),
    addBlocking: (id, etag, targetId) => send(AddBlockingDocument, etag, { id, targetId, ifMatch: etag }),
    removeBlocking: (id, etag, targetId) => send(RemoveBlockingDocument, etag, { id, targetId, ifMatch: etag }),
    addBlockedBy: (id, etag, targetId) => send(AddBlockedByDocument, etag, { id, targetId, ifMatch: etag }),
    removeBlockedBy: (id, etag, targetId) => send(RemoveBlockedByDocument, etag, { id, targetId, ifMatch: etag })
  };
}
