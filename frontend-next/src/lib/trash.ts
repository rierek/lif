import {
  EmptyTrashDocument,
  RestoreItemDocument,
  TrashedItemsDocument,
  type RestoreItemMutation,
  type TrashedItemsQuery
} from '@/graphql/writes/generated';
import { client, connection } from '@/lib/client';
import { NoAnswerError, raise } from '@/lib/mutate';

export type TrashedItem = TrashedItemsQuery['trashedItems'][number];
/** A link that a delete removed and a restore could not put back: `from` held a `kind` link (parent, blocking, blocked_by). */
export type LostLink = RestoreItemMutation['restoreItem']['notRestoredLinks'][number];

/** The trash, newest first. Never cached: the CLI and the TUI fill it too. */
export async function loadTrash(): Promise<TrashedItem[]> {
  const result = await client.query(TrashedItemsDocument, {}, { requestPolicy: 'network-only' }).toPromise();
  if (result.error) throw new Error(result.error.graphQLErrors[0]?.message ?? result.error.message);
  return result.data?.trashedItems ?? [];
}

/** Brings an item back. The live feed shows it again; the links it could not re-add are returned. */
export async function restoreItem(id: string): Promise<{ title: string; lost: LostLink[] }> {
  connection.assertWritable();
  const result = await client.mutation(RestoreItemDocument, { id }).toPromise();
  raise(connection, result.error);
  const { item, notRestoredLinks } = result.data!.restoreItem;
  return { title: item.title, lost: notRestoredLinks };
}

/**
 * Removes for good what the trash held up to `before` and returns how many items that were. Pass the `deletedAt` of the
 * newest item the person saw: an item deleted after the list was made (by the CLI, the TUI or another tab) stays.
 */
export async function emptyTrash(before: string): Promise<number> {
  connection.assertWritable();
  const result = await client.mutation(EmptyTrashDocument, { before }).toPromise();
  raise(connection, result.error);
  return result.data!.emptyTrash;
}

/** One sentence per link: which item lost which kind of link. Used by the Undo notice and the Trash page. */
export function lostLinksText(lost: readonly LostLink[]): string {
  const kinds: Record<string, string> = { parent: 'parent', blocking: 'blocking', blocked_by: 'blocked-by' };
  // `to` is set when the restored item's own link pointed at an item that is gone.
  return lost.map((l) => `the ${kinds[l.kind] ?? l.kind} link ${l.to ? `to ${l.to}` : `of ${l.from}`}`).join(', ');
}

/** What to say about a restore or an emptying that did not answer well: without an answer, it may have happened. */
export function trashFailure(what: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (!(error instanceof NoAnswerError)) return `Could not ${what}: ${message}`;
  return `${what.charAt(0).toUpperCase()}${what.slice(1)}: ${message}`;
}
