import { CONFLICT_TEXTS } from '@/components/item-edit/conflict-banner-model';
import { shortTitle } from '@/lib/palette';
import type { ItemPatch, Row } from '@/lib/live-store';
import { BatchError, NoAnswerError, type BatchFailure, type ItemChange } from '@/lib/mutate';
import { withoutAdvice } from '@/lib/refusal';

/** The checked rows the list shows, in the order of the list. The table keeps the keys of rows that left the view; the bar counts and changes only these. */
export function checkedRows(checked: ReadonlySet<string>, rows: readonly Row[]): Row[] {
  return checked.size === 0 ? [] : rows.filter((row) => checked.has(row.id));
}

/** The links a change adds or removes: `value` is the ID of the other item X. */
export type LinkField = 'addBlockedBy' | 'removeBlockedBy' | 'addBlocking' | 'removeBlocking';

/** The fields a bulk change sets to one value (`parent`: an item ID, or `''` for none), the two that add a tag to the rows or remove one, and the link changes. */
export type BulkField = 'status' | 'type' | 'priority' | 'parent' | 'addTags' | 'removeTags' | 'archived' | LinkField;

/**
 * Who is linked to whom, whichever file declares the link: a row's `blockedByIds` and `blockingIds` are what its own file says; the other
 * side of a link lives in the file of the other item, so the index reads every live row once and records both sides.
 */
export interface LinkIndex {
  /** The IDs a row is blocked by. */
  blockedBy: ReadonlyMap<string, ReadonlySet<string>>;
  /** The IDs a row blocks. */
  blocking: ReadonlyMap<string, ReadonlySet<string>>;
}
const NO_LINKS: LinkIndex = { blockedBy: new Map(), blocking: new Map() };

export function linkIndex(live: Iterable<Row>): LinkIndex {
  const blockedBy = new Map<string, Set<string>>();
  const blocking = new Map<string, Set<string>>();
  const put = (map: Map<string, Set<string>>, id: string, other: string) => {
    const set = map.get(id);
    if (set) set.add(other);
    else map.set(id, new Set([other]));
  };
  for (const row of live) {
    for (const x of row.blockedByIds) {
      put(blockedBy, row.id, x);
      put(blocking, x, row.id);
    }
    for (const x of row.blockingIds) {
      put(blocking, row.id, x);
      put(blockedBy, x, row.id);
    }
  }
  return { blockedBy, blocking };
}

/** The IDs linked to any of the rows in one direction, each with the rows it is linked to. */
export function linkedTo(rows: readonly Row[], direction: 'blockedBy' | 'blocking', links: LinkIndex): Map<string, number> {
  const count = new Map<string, number>();
  for (const row of rows) for (const id of links[direction].get(row.id) ?? []) count.set(id, (count.get(id) ?? 0) + 1);
  return count;
}

const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The spelling of `tag` the row stores, or `undefined` (tags compare without case). */
export const tagOf = (row: Row, tag: string) => row.tags.find((have) => sameTag(have, tag));

const linked = (links: LinkIndex, a: string, b: string) => links.blockedBy.get(a)?.has(b) || links.blocking.get(a)?.has(b);

function patchOf(row: Row, field: BulkField, value: string, defaultPriority: string, links: LinkIndex): ItemPatch | null {
  switch (field) {
    // An item is not linked to itself, and a pair with any link between them (either direction, either file) gets no second one.
    case 'addBlockedBy':
    case 'addBlocking':
      return row.id === value || linked(links, row.id, value) ? null : { [field]: [value] };
    // Removal names the direction the link has; the server removes it from the file that declares it.
    case 'removeBlockedBy':
      return links.blockedBy.get(row.id)?.has(value) ? { removeBlockedBy: [value] } : null;
    case 'removeBlocking':
      return links.blocking.get(row.id)?.has(value) ? { removeBlocking: [value] } : null;
    case 'addTags':
      return tagOf(row, value) === undefined ? { addTags: [value] } : null;
    case 'removeTags': {
      const have = tagOf(row, value);
      return have === undefined ? null : { removeTags: [have] };
    }
    // `'true'` into the archive, `'false'` out of it. The caller leaves out what may not go: the unfinished rows.
    case 'archived':
      return row.archived === (value === 'true') ? null : { archived: value === 'true' };
    case 'parent':
      return (row.parentId ?? '') === value ? null : { parent: value };
    case 'priority':
      return (row.priority || defaultPriority) === value ? null : { priority: value };
    default:
      return row[field] === value ? null : { [field]: value };
  }
}

/** What a bulk change did, in one sentence with the field and the value; `undefined` for links, which the bar only counts. */
export function doneSentence(field: BulkField, value: string, count: number, titleOf: (id: string) => string, was: readonly Row[] = []): string | undefined {
  const items = `${count} item${count === 1 ? '' : 's'}`;
  switch (field) {
    case 'status':
    case 'type':
    case 'priority':
      return `Set ${field} of ${items} to ${value}.`;
    case 'archived':
      return `${value === 'true' ? 'Archived' : 'Unarchived'} ${items}.`;
    case 'parent': {
      if (value) return `Moved ${items} to “${shortTitle(titleOf(value))}”.`;
      // The one parent they all had is named, as for a single item (`movedOut`); `titleOf` answers the ID where it knows no title.
      const from = was.every((row) => row.parentId === was[0]!.parentId) ? was[0]?.parentId : undefined;
      const title = from ? titleOf(from) : undefined;
      return title !== undefined && title !== from ? `Moved ${items} out of “${shortTitle(title)}”.` : `Removed the parent of ${items}.`;
    }
    case 'addTags':
      return `Added “${value}” to ${items}.`;
    case 'removeTags':
      return `Removed “${value}” from ${items}.`;
    default:
      return undefined;
  }
}

/**
 * The changes that set `field` to `value` on the rows: one per row that lacks it, each based on the etag of its live row.
 * A row without a priority has the default one. `addTags` adds the tag to the rows without it, `removeTags` removes it from the
 * rows with it; both ignore case, and removal names the tag as the row stores it. The link fields take the other item X as `value` and
 * need the `links` of the live rows (`linkIndex`): adding skips X itself and any row already linked with X; removing takes the rows that have X in that direction.
 */
export function bulkChanges(rows: readonly Row[], field: BulkField, value: string, defaultPriority = '', links: LinkIndex = NO_LINKS): ItemChange[] {
  return rows.flatMap((row) => {
    const patch = patchOf(row, field, value, defaultPriority, links);
    return patch ? [{ id: row.id, etag: row.etag, patch }] : [];
  });
}

/** An item the action created before it wrote the rows (a new parent). */
export interface Created {
  id: string;
  title: string;
}

/** What the bar tells after a bulk write; `created` is the item the action made first, which exists whatever the write did. */
export type BulkOutcome = Result & { created?: Created };

type Result =
  /** `said` names what the change did; without it the bar counts. */
  /** `archived`: the change moved items into the archive; the first of them. */
  | { kind: 'done'; count: number; said?: string; archived?: string }
  /** Undo wrote the rows back. */
  | { kind: 'undone'; count: number }
  /** The server refused the undo (an item changed since) and wrote nothing. */
  /** `still`: the server confirmed that the items of the Archive that was to be undone are still archived. */
  | { kind: 'undo-refused'; failures: readonly BatchFailure[]; still?: string }
  /** The server refused the call and wrote nothing. `again`: a refusal is a conflict, so repeating the action on the current rows may work. */
  | { kind: 'refused'; failures: readonly BatchFailure[]; again: boolean }
  /** A write failed after `changed` items were written: it stopped at `stoppedAt`; `notChanged` items (that one, unless the server wrote its own file, and the rest) are as they were. */
  | { kind: 'partial'; changed: number; stoppedAt: BatchFailure; notChanged: number; undo?: true }
  /** Anything else: the connection is stale, the server did not answer, an unknown error. */
  | { kind: 'error'; message: string };

export function outcomeOf(error: unknown): BulkOutcome {
  // Without an answer the write may have landed, so nothing says that nothing was changed.
  if (error instanceof NoAnswerError) return { kind: 'error', message: 'No answer from the server. The items may have changed already.' };
  if (!(error instanceof BatchError)) return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  if (error.written.length > 0) {
    const stoppedAt = error.failures[0] ?? { id: error.skipped[0] ?? '', code: error.code ?? '', message: error.message };
    return { kind: 'partial', changed: error.written.length, stoppedAt, notChanged: error.skipped.length + (error.written.some((item) => item.id === stoppedAt.id) ? 0 : 1) };
  }
  return { kind: 'refused', failures: error.failures, again: error.failures.some((failure) => failure.code === 'CONFLICT') };
}

/** `outcomeOf` for an Undo that failed: a refusal undid nothing, and a stop midway counts what was undone. */
export function undoOutcome(error: unknown): BulkOutcome {
  const failed = outcomeOf(error);
  if (failed.kind === 'refused') return { kind: 'undo-refused', failures: failed.failures };
  return failed.kind === 'partial' ? { ...failed, undo: true } : failed;
}

/** What the refusal of one item says: a conflict reads as on the conflict banner of the drawer, anything else as the server puts it. */
export const failureText = (failure: BatchFailure) =>
  failure.code === 'CONFLICT'
    ? CONFLICT_TEXTS.headline
    : failure.takenPath
      ? `A file with its name is in the way: ${failure.takenPath}. Rename or remove that file, then try again.`
      : withoutAdvice(failure.message);

/** `failureText` of an Undo: the person opened nothing, the item changed since the change that was to be undone. */
export const undoFailureText = (failure: BatchFailure) => (failure.code === 'CONFLICT' ? 'It changed since.' : failureText(failure));

/** The one text of several refusals that are all alike, else `null`. */
export function sharedFailure(failures: readonly BatchFailure[], text = failureText): string | null {
  if (failures.length < 2) return null;
  const first = text(failures[0]!);
  return failures.every((failure) => text(failure) === first) ? first : null;
}

/** What a pick of a value does to the checked items: how many it changes and, when some have it, how many already do. */
export const previewText = (changes: number, total: number) => (changes === total ? `changes ${changes}` : `changes ${changes} · already ${total - changes}`);

/** How many checked items have the tag or link a row takes away. */
export const onItems = (count: number) => `on ${count} ${count === 1 ? 'item' : 'items'}`;
