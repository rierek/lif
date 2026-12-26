import type { ItemPatch, Row } from '@/lib/live-store';
import { refusedField } from '@/lib/refusal';

/** A link of a form: the linked item, and whether Save takes the link away. */
export interface RelationEntry {
  id: string;
  title: string;
  /** Its status now; none while the store has no row for it. */
  status?: string;
  removed?: boolean;
}

type Ref = { id: string; title: string };

/** What the two link fields of a form are made of. */
export interface LinkSource {
  /** The item the links are of; a new item has none. */
  item?: string;
  /** The links the server knows of, whichever file declares them; `null` while they load. A new item has empty lists. */
  stored: { blockedBy: readonly Ref[]; blockedItems: readonly Ref[] } | null;
  /** The links the item's own file lists, the ones the answer does not name yet included. */
  own?: Pick<Row, 'blockedByIds' | 'blockingIds'>;
  /** The changes of the form. */
  pending: ItemPatch;
  /** The rows of the store: the current titles. */
  rows: ReadonlyMap<string, Row>;
  /** Why the stored links did not load. */
  loadError?: string;
  /** The server's message of the refused save, or `null`. */
  refusal: string | null;
}

function entries(refs: readonly Ref[], own: readonly string[], added: ItemPatch['addBlocking'], removed: ItemPatch['removeBlocking'], rows: ReadonlyMap<string, Row>): RelationEntry[] {
  const titles = new Map(refs.map((ref) => [ref.id, ref.title]));
  // A link of the own file stands before the answer that names it, unless the store has no row for it: the store holds no archived
  // item, so only the answer names one. Save sends only what the person added or removed, so an unlisted link stays in the file.
  const fresh = own.filter((id) => rows.has(id));
  return [...new Set([...titles.keys(), ...fresh, ...(added ?? [])])].map((id) => ({
    id,
    title: rows.get(id)?.title ?? titles.get(id) ?? id,
    status: rows.get(id)?.status,
    ...(removed?.includes(id) && { removed: true })
  }));
}

/**
 * The list a refused save speaks of: a message about a link goes under the field that added one. With additions in both, the
 * direction of the refusal decides. A text `refusedField` does not know goes there too when it speaks of blocking.
 */
function refused(message: string | null, { addBlockedBy, addBlocking }: ItemPatch): 'blockedBy' | 'blocking' | null {
  if (!message) return null;
  const field = refusedField(message);
  if (field === 'parent' || field === 'prefix' || (!field && !/block/i.test(message))) return null;
  const toBlockedBy = field ? field !== 'blocking' : /blocked.by|blocker/i.test(message);
  if (addBlockedBy?.length && (!addBlocking?.length || toBlockedBy)) return 'blockedBy';
  return addBlocking?.length ? 'blocking' : null;
}

/** The two link lists as the form shows them, the stored links with the changes on top, and the list a refusal belongs to. */
export function linkValues({ stored, own, pending, rows, refusal }: LinkSource) {
  return {
    blockedBy: stored && entries(stored.blockedBy, own?.blockedByIds ?? [], pending.addBlockedBy, pending.removeBlockedBy, rows),
    blocking: stored && entries(stored.blockedItems, own?.blockingIds ?? [], pending.addBlocking, pending.removeBlocking, rows),
    refused: refused(refusal, pending)
  };
}
