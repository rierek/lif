import type { Client, TypedDocumentNode } from 'urql';
import {
  AddBlockedByDocument,
  AddBlockingDocument,
  CompleteItemDocument,
  RemoveBlockedByDocument,
  RemoveBlockingDocument,
  ScrapItemDocument,
  SetParentDocument,
  UpdateItemDocument,
  type ItemRowFragment
} from '@/graphql/generated';
import type { Connection } from '@/lib/connection';
import type { Draft, ItemPatch, LiveStore } from '@/lib/live-store';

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

/**
 * The item writes of the UI. Every method takes the etag of the row the change is based on and sends it as `ifMatch`.
 * `createItem` and `deleteItem` are not here: the server takes no `ifMatch` for them (see beans-mymm).
 */
export interface Mutator {
  updateItem(id: string, etag: string, patch: ItemPatch): Promise<ItemRowFragment>;
  /** Completes the item; the server writes the status and the summary section. `commit` is a git ref, empty for none. */
  completeItem(id: string, etag: string, text: { summary?: string; commit?: string }): Promise<ItemRowFragment>;
  /** Scraps the item; the server writes the status and the reason section. */
  scrapItem(id: string, etag: string, reason: string): Promise<ItemRowFragment>;
  setParent(id: string, etag: string, parentId: string | null): Promise<ItemRowFragment>;
  addBlocking(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  removeBlocking(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  addBlockedBy(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
  removeBlockedBy(id: string, etag: string, targetId: string): Promise<ItemRowFragment>;
}

type Link = Pick<Connection, 'assertWritable' | 'wrote'>;
type Row = { [field: string]: ItemRowFragment };

export function createMutator(client: Pick<Client, 'mutation'>, link: Link): Mutator {
  async function send<Data extends Row, Vars extends object>(
    document: TypedDocumentNode<Data, Vars>,
    etag: string,
    variables: Vars
  ): Promise<ItemRowFragment> {
    if (!etag) throw new TypeError('a write needs the etag of the item');
    link.assertWritable();
    const result = await client.mutation(document, variables).toPromise();
    const { error } = result;
    // A response of any kind tells the status; a failed connection says nothing about permission.
    const status: number | undefined = error ? error.response?.status : 200;
    if (status !== undefined) link.wrote(status);
    if (error) {
      const first = error.graphQLErrors[0];
      const code = first?.extensions?.code;
      if (code === 'CONFLICT') throw new ConflictError(first.message);
      throw new WriteError(first?.message ?? error.message, typeof code === 'string' ? code : undefined);
    }
    return Object.values(result.data as Data)[0];
  }

  return {
    updateItem: (id, etag, patch) => send(UpdateItemDocument, etag, { id, input: { ...patch, ifMatch: etag } }),
    completeItem: (id, etag, { summary, commit }) =>
      send(CompleteItemDocument, etag, { id, summary: summary || null, commit: commit || null, ifMatch: etag }),
    scrapItem: (id, etag, reason) => send(ScrapItemDocument, etag, { id, reason, ifMatch: etag }),
    setParent: (id, etag, parentId) => send(SetParentDocument, etag, { id, parentId, ifMatch: etag }),
    addBlocking: (id, etag, targetId) => send(AddBlockingDocument, etag, { id, targetId, ifMatch: etag }),
    removeBlocking: (id, etag, targetId) => send(RemoveBlockingDocument, etag, { id, targetId, ifMatch: etag }),
    addBlockedBy: (id, etag, targetId) => send(AddBlockedByDocument, etag, { id, targetId, ifMatch: etag }),
    removeBlockedBy: (id, etag, targetId) => send(RemoveBlockedByDocument, etag, { id, targetId, ifMatch: etag })
  };
}

/**
 * Saves the draft of an item with the etag it started from. On success the draft is dropped; one edited while the
 * save ran stays, based on the etag the save returned. On a conflict or any other failure the draft stays, untouched, and the error is thrown: the caller decides
 * (show it, let the user reload the row and merge); the save is never retried.
 */
export async function saveDraft(mutator: Mutator, store: Pick<LiveStore, 'getDraft' | 'settleDraft'>, id: string): Promise<ItemRowFragment> {
  const draft: Draft | undefined = store.getDraft(id);
  if (!draft) throw new Error(`no draft for ${id}`);
  const row = await mutator.updateItem(id, draft.baseEtag, draft.patch);
  store.settleDraft(id, draft, row.etag);
  return row;
}
