import type { Row } from '@/lib/live-store';
import type { ItemChange } from '@/lib/mutate';
import type { LinkIndex } from './bulk-model';

type ItemPatch = ItemChange['patch'];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const lacks = (tags: readonly string[], tag: string) => !tags.some((have) => same(have, tag));
const without = (list: readonly string[], gone: readonly string[]) => list.filter((id) => !gone.includes(id));
const extra = (list: readonly string[], base: readonly string[]) => list.filter((id) => !base.includes(id));

/**
 * The rows with the links they have whichever file declares them. A row names only the links its own file declares; the other side
 * of a link is in the row of the other item, and `links` (`linkIndex` of the live rows) has both.
 */
export const withLinks = (rows: readonly Row[], links: LinkIndex): Row[] =>
  rows.map((row) => ({ ...row, blockedByIds: [...(links.blockedBy.get(row.id) ?? [])], blockingIds: [...(links.blocking.get(row.id) ?? [])] }));

/**
 * The row after `patch` was written to it, with the etag the write returned. Used after a stop midway, when the server names the
 * items it wrote (and their etags) but sends no rows. A new parent clears the order key (D96).
 */
export function afterPatch(row: Row, patch: ItemPatch, etag: string): Row {
  let tags = row.tags;
  if (patch.tags != null) tags = patch.tags;
  else if (patch.addTags != null || patch.removeTags != null) {
    const gone = patch.removeTags ?? [];
    tags = [...row.tags.filter((tag) => !gone.some((g) => same(g, tag))), ...(patch.addTags ?? []).filter((tag) => !row.tags.some((have) => same(have, tag)))];
  }
  const parentId = patch.parent == null ? (row.parentId ?? null) : patch.parent || null;
  const blocking = [...without(row.blockingIds, patch.removeBlocking ?? []), ...extra(patch.addBlocking ?? [], row.blockingIds)];
  const blockedBy = [...without(row.blockedByIds, patch.removeBlockedBy ?? []), ...extra(patch.addBlockedBy ?? [], row.blockedByIds)];
  return {
    ...row,
    status: patch.status ?? row.status,
    type: patch.type ?? row.type,
    priority: patch.priority ?? row.priority,
    tags,
    parentId,
    order: parentId === (row.parentId ?? null) ? row.order : '',
    archived: patch.archived ?? row.archived,
    blockingIds: blocking,
    blockedByIds: blockedBy,
    etag
  };
}

/**
 * The changes that set the `after` rows (the rows as the bulk change left them, with their new etags) back to the `before` rows, field by
 * field. A new parent cleared the order key (D96), so `order` comes back with the parent. A link the change removed from the file of
 * another item is added back on the checked item: the link is the same, its file differs. Each change carries the etag of its `after` row.
 */
export function inverseChanges(before: readonly Row[], after: readonly Row[]): ItemChange[] {
  const was = new Map(before.map((row) => [row.id, row]));
  return after.flatMap((now) => {
    const row = was.get(now.id);
    const patch = row && inversePatch(row, now);
    return patch ? [{ id: now.id, etag: now.etag, patch }] : [];
  });
}

function inversePatch(was: Row, now: Row): ItemPatch | null {
  const patch: ItemPatch = {};
  if (was.status !== now.status) patch.status = was.status;
  if (was.type !== now.type) patch.type = was.type;
  if (was.priority !== now.priority) patch.priority = was.priority;
  // Add and remove, not the whole list: the server refuses a hand-edited tag with capitals in `tags`, and an undo must not touch the other tags.
  const added = now.tags.filter((tag) => lacks(was.tags, tag));
  const removed = was.tags.filter((tag) => lacks(now.tags, tag));
  if (added.length) patch.removeTags = added;
  if (removed.length) patch.addTags = removed.map((tag) => tag.toLowerCase());
  if ((was.parentId ?? '') !== (now.parentId ?? '')) patch.parent = was.parentId ?? '';
  if ((was.order ?? '') !== (now.order ?? '')) patch.order = was.order ?? '';
  // Goes alone: a move changes no other field.
  if (was.archived !== now.archived) patch.archived = was.archived;
  const link = (a: readonly string[], b: readonly string[]) => [extra(a, b), extra(b, a)] as const;
  const [addBlocking, removeBlocking] = link(was.blockingIds, now.blockingIds);
  const [addBlockedBy, removeBlockedBy] = link(was.blockedByIds, now.blockedByIds);
  if (addBlocking.length) patch.addBlocking = addBlocking;
  if (removeBlocking.length) patch.removeBlocking = removeBlocking;
  if (addBlockedBy.length) patch.addBlockedBy = addBlockedBy;
  if (removeBlockedBy.length) patch.removeBlockedBy = removeBlockedBy;
  return Object.keys(patch).length > 0 ? patch : null;
}
