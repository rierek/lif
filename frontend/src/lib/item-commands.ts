/**
 * The commands on items that write at once, with no dialog: each answers the sentence to show and, when it wrote, the way back.
 * A menu, the drawer and the palette ask for them through `ItemActionFlow`. Without React; loaded with the first command.
 */
import { ItemStateDocument, Placement } from '@/graphql/writes/generated';
import { arrived, departed, versioned } from '@/lib/arrived';
import { client } from '@/lib/client';
import { heldBack, holdUntilListed } from '@/lib/held-back';
import { commandsRunning } from '@/lib/item-off';
import { liveStore, type ItemPatch, type Row } from '@/lib/live-store';
import { BatchError, ConflictError, mayBeWritten, type BatchFailure, type ItemChange } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { siblingGroup, type OrderConfig } from '@/lib/order';
import { shortTitle } from '@/lib/palette';
import { undoWrite, writeItem } from '@/lib/palette-write';
import { withoutAdvice } from '@/lib/refusal';
import { itemWriter } from '@/lib/use-item-write';

/** What a command says. `undo` is there when it wrote and can be taken back; a refusal has none. */
export interface Said {
  message: string;
  /** A second line under it: the path of a file in the way. */
  detail?: string;
  /** A way to look at what the message speaks of: the item `item` in its drawer, or the Archive view at the row of `reveal`. */
  open?: { label: 'Open'; item: string } | { label: 'Open archive'; reveal: string };
  undo?: () => Promise<Said>;
}

/** An item as a command writes it: `etag` is the version the write is made against. */
interface Target {
  id: string;
  title: string;
  etag: string;
}

/** What the message says was done; `Restored` is an Undo, which has none of its own. */
type Done = 'Archived' | 'Unarchived' | 'Restored';

const quoted = (title: string) => `“${shortTitle(title)}”`;
const named = (targets: readonly Target[]) => (targets.length === 1 ? quoted(targets[0]!.title) : `${targets.length} items`);

/** The finished items into the archive, in one call: one refusal moves none. No row: each left the list before the command ran. */
export const archiveItems = async (rows: readonly Row[]): Promise<Said> =>
  rows.length === 0
    ? { message: 'Nothing was changed. The item changed meanwhile.' }
    : move(
        rows.map((row) => ({ id: row.id, title: row.title, etag: itemWriter.version(row.id) ?? row.etag })),
        true,
        'Archived'
      );

/** One item out of the archive, on the version the server has now: the drawer of an archived item gets no live event. */
export async function unarchiveItem(id: string, title = id): Promise<Said> {
  const { data, error } = await client.query(ItemStateDocument, { id }, { requestPolicy: 'network-only' }).toPromise();
  if (error) return { message: `Nothing was changed. ${error.graphQLErrors[0]?.message ?? 'The server did not answer.'}` };
  const item = data?.item;
  if (!item) return { message: `${quoted(title)} does not exist any more.` };
  if (!item.archived) return { message: `${quoted(item.title)} is not archived any more.` };
  return move([item], false, 'Unarchived');
}

/**
 * One fix of the Problems page: one change of the item whose file declares the fault, on its newest version. `undone` is the
 * sentence of its Undo; without it the server would refuse to write the old state back, so there is none.
 */
export async function fixItem(row: Row, patch: ItemPatch, said: string, undone?: string): Promise<Said> {
  const held = heldBack(row.id);
  if (held) return { message: `Nothing was changed. ${held}` };
  const done = await writeItem(itemWriter, row, patch);
  if (!('version' in done)) return { message: done.again ? `${quoted(row.title)} changed on disk. Try again.` : done.message };
  return {
    message: said,
    undo:
      undone === undefined
        ? undefined
        : async () => {
            const back = await undoWrite(itemWriter, done, liveStore.getSnapshot().rows.get(row.id));
            return { message: back.startsWith('Restored') ? undone : back };
          }
  };
}

/**
 * "Remove all": the links that are not needed out of every file that declares one, in one call. `links` is how many links the
 * change of one file takes out, `back` the change that restores them.
 */
export async function removeLinks(changes: readonly { row: Row; patch: ItemPatch; back: ItemPatch; links: number }[]): Promise<Said> {
  const held = changes.find(({ row }) => heldBack(row.id));
  if (held) return { message: `Nothing was changed. ${heldBack(held.row.id)}` };
  const of = (id: string | undefined) => changes.find(({ row }) => row.id === id);
  const counted = (items: readonly { id: string }[]) => items.reduce((sum, { id }) => sum + of(id)!.links, 0);
  const write = (items: readonly ItemChange[], undoing: boolean): Promise<Said> =>
    writeAll(
      items,
      (failure, conflict, message) => {
        const row = of(failure?.id)?.row;
        // The Undo button is gone by then: nothing to try again.
        return conflict ? `${row ? quoted(row.title) : 'An item'} changed ${undoing ? 'since.' : 'on disk. Try again.'}` : message;
      },
      (written, rest, failure) => {
        // `PARTIAL_WRITE` on a file: it is written, but the link still stands in another one. Neither counted nor taken back.
        const gone = written.filter(({ id }) => !(failure?.code === 'PARTIAL_WRITE' && failure.id === id));
        if (gone.length === 0) return { message: rest.trim() };
        const n = counted(gone);
        const all = counted(items);
        const links = `${n < all ? `${n} of ${all}` : n} link${all === 1 ? '' : 's'}`;
        const back = () =>
          write(
            gone.map(({ id, etag }) => ({ id, etag, patch: of(id)!.back })),
            true
          );
        return { message: `${undoing ? 'Restored' : 'Removed'} ${links}.${rest}`, undo: undoing ? undefined : back };
      },
      // `PARTIAL_WRITE`: a file is written and a later step failed, so the reason stands alone.
      (reason, failure) => ({ message: failure?.code === 'PARTIAL_WRITE' ? reason : `${undoing ? 'Nothing was undone.' : 'Nothing was changed.'} ${reason}` })
    );
  return write(
    changes.map(({ row, patch }) => ({ id: row.id, etag: itemWriter.version(row.id) ?? row.etag, patch })),
    false
  );
}

/**
 * One `updateItems` of a command, its items held meanwhile. `done` words what was written: all of it, or the part before a write
 * failed, with `rest` the reason. `refused` words a call that wrote nothing.
 */
async function writeAll(
  changes: readonly ItemChange[],
  reasonOf: (failure: BatchFailure | undefined, conflict: boolean, message: string, others: number) => string,
  done: (written: readonly { id: string; etag: string }[], rest: string, failure?: BatchFailure) => Said | Promise<Said>,
  refused: (reason: string, failure: BatchFailure | undefined) => Said | Promise<Said>
): Promise<Said> {
  changes.forEach(({ id }) => commandsRunning.add(id));
  try {
    return await done(await mutator.updateItems([...changes]), '');
  } catch (error) {
    if (mayBeWritten(error)) return { message: (error as Error).message };
    const failure = error instanceof BatchError ? error.failures[0] : undefined;
    const conflict = failure ? failure.code === 'CONFLICT' : error instanceof ConflictError;
    const others = error instanceof BatchError ? Math.max(0, error.failures.length - 1) : 0;
    const reason = reasonOf(failure, conflict, withoutAdvice(failure?.message ?? (error as Error).message), others);
    if (error instanceof BatchError && error.written.length > 0) return await done(error.written, ` ${reason}`, failure);
    return await refused(reason, failure);
  } finally {
    changes.forEach(({ id }) => commandsRunning.delete(id));
  }
}

async function move(targets: readonly Target[], archived: boolean, done: Done): Promise<Said> {
  const no = done === 'Restored' ? 'Nothing was undone.' : 'Nothing was changed.';
  for (const { id } of targets) {
    const held = heldBack(id);
    if (held) return { message: `${no} ${commandsRunning.has(id) ? 'A change of this item is still on its way.' : held}` };
  }
  /** The message for `written`, which holds the new versions, once the list shows them where they are now. */
  const moved = async (written: readonly { id: string; etag: string }[], rest: string): Promise<Said> => {
    await (archived ? departed(written.map((item) => item.id)) : Promise.all(written.map((item) => arrived(item.id))));
    const now = written.map(({ id, etag }) => ({ id, etag, title: targets.find((target) => target.id === id)!.title }));
    const of = written.length < targets.length ? `${written.length} of ${targets.length} items` : named(now);
    // The Undo of an Unarchive: "Restored" would not say where the item is now.
    const what = done === 'Restored' && archived ? `Archived ${of} again` : `${done} ${of}`;
    return {
      message: `${what}.${rest}`,
      open: done === 'Archived' ? { label: 'Open archive', reveal: now[0]!.id } : undefined,
      undo: done === 'Restored' ? undefined : () => move(now, !archived, 'Restored')
    };
  };
  const targetOf = (failure: BatchFailure | undefined) => targets.find((target) => target.id === failure?.id) ?? targets[0]!;
  return writeAll(
    targets.map(({ id, etag }) => ({ id, etag, patch: { archived } })),
    (failure, conflict, message, others) => {
      const title = quoted(targetOf(failure).title);
      const reason = failure?.takenPath
        ? `${title} was not ${archived ? 'archived' : 'unarchived'}: ${archived ? 'the archive' : 'the items folder'} already has a file with its name. Rename or remove that file, then try again.`
        : !conflict
          ? message
          : done === 'Restored'
            ? `${title} changed since.`
            : `${title} changed on disk. Try again.`;
      // Of several refused items the first is named; the others are counted.
      return others > 0 ? `${reason} And ${others} more.` : reason;
    },
    // A write that failed after others went through: those moved, and they can be taken back.
    moved,
    async (reason, failure) => {
      const target = targetOf(failure);
      const taken = failure?.takenPath;
      // A refused Undo of an Archive: where the item is, said only when the server confirms it.
      const still =
        done === 'Restored' &&
        !archived &&
        targets.length === 1 &&
        (await client.query(ItemStateDocument, { id: target.id }, { requestPolicy: 'network-only' }).toPromise()).data?.item?.archived === true;
      return {
        // `PARTIAL_WRITE`: the file is written and a later step failed, so the server's reason stands alone.
        message: `${taken || failure?.code === 'PARTIAL_WRITE' ? '' : `${no} `}${reason}${still ? ' It is still archived.' : ''}`,
        detail: taken,
        open: still ? { label: 'Open', item: target.id } : undefined
      };
    }
  );
}

/** Where `moveItem` takes an item: to another place among its siblings, or under another parent (`null`: the top level). */
export type MoveTo = { position: Placement; anchorId?: string } | { parent: string | null };

/**
 * The write of a move, for a menu and the typed places of the palette. `shows`: whether the screen shows that the item changed places
 * with the siblings it `passed`; else the message of a new place says that the view keeps its own order.
 */
export type Shows = (moved: Row, passed: readonly Row[]) => boolean;

export async function moveItem(id: string, to: MoveTo, config: OrderConfig, shows: Shows): Promise<Said> {
  const item = liveStore.getSnapshot().rows.get(id);
  if (!item) return { message: 'Nothing was changed. This item is not in the list any more.' };
  const held = heldBack(id);
  if (held) return { message: `Nothing was changed. ${commandsRunning.has(id) ? 'A change of this item is still on its way.' : held}` };
  return 'parent' in to ? reparent(item, to.parent) : place(item, to, config, shows);
}

/** A new parent goes through the item writer, like every edit; the server clears the hand order, and Undo brings both back. */
async function reparent(item: Row, parent: string | null): Promise<Said> {
  const written = await holdUntilListed(item.id, () => writeItem(itemWriter, item, { parent: parent ?? '' }));
  if (!('version' in written)) return { message: written.again ? `Nothing was changed. ${quoted(item.title)} changed on disk. Try again.` : written.message };
  return {
    message: parent === null ? movedOut(item.title, await titleOf(item.parentId!), item.parentId!) : `Moved ${quoted(item.title)} to ${quoted(await titleOf(parent))}.`,
    undo: async () => {
      const held = heldBack(item.id);
      return { message: held ? `Nothing was undone. ${held}` : await holdUntilListed(item.id, () => undoWrite(itemWriter, written, liveStore.getSnapshot().rows.get(item.id))) };
    }
  };
}

/** The title of an item, from the server where the list does not hold it (an archived parent), else its ID. */
export const titleOf = async (id: string): Promise<string> =>
  liveStore.getSnapshot().rows.get(id)?.title ?? (await client.query(ItemStateDocument, { id }).toPromise()).data?.item?.title ?? id;

/** What the message says of an item taken out of the parent `parentId`; `parent` is what `titleOf` found for it: the ID where no such item exists. */
export const movedOut = (title: string, parent: string, parentId: string) =>
  parent === parentId ? `Removed the parent of ${quoted(title)}.` : `Moved ${quoted(title)} out of ${quoted(parent)}.`;

/** One `placeItem`. `undoes` is the version an earlier place left: this one takes it back. */
async function place(item: Row, to: { position: Placement; anchorId?: string }, config: OrderConfig, shows: Shows, undoes?: string): Promise<Said> {
  const { id } = item;
  const { rows } = liveStore.getSnapshot();
  const group = siblingGroup(rows, item, config);
  const from = group.findIndex((row) => row.id === id);
  const before = group[from - 1];
  const anchor = group.filter((row) => row.id !== id).findIndex((row) => row.id === to.anchorId);
  /** Where the ask takes the item in the group it was made in. */
  const at = { FIRST: 0, UP: from - 1, DOWN: from + 1, LAST: group.length - 1, BEFORE: anchor, AFTER: anchor + 1 }[to.position];
  const passed = at < from ? group.slice(at, from) : group.slice(from + 1, at + 1);
  commandsRunning.add(id);
  try {
    const { etag } = await mutator.placeItem(id, undoes ?? itemWriter.version(id) ?? item.etag, to.position, to.anchorId);
    await versioned(id, etag);
    if (undoes) return { message: `Restored ${quoted(item.title)}.` };
    const back = before ? { position: Placement.After, anchorId: before.id } : { position: Placement.First };
    return {
      message: (await placed(item, group, at, etag, config)) + (shows(item, passed) ? '' : ' This view keeps its own order.'),
      undo: async () => {
        const now = liveStore.getSnapshot().rows.get(id);
        const held = heldBack(id);
        if (!now) return { message: `Nothing was undone. ${quoted(item.title)} changed since.` };
        return held ? { message: `Nothing was undone. ${held}` } : place(now, back, config, shows, etag);
      }
    };
  } catch (error) {
    if (mayBeWritten(error)) return { message: (error as Error).message };
    const batch = error instanceof BatchError ? error : undefined;
    const failure = batch?.failures[0];
    const title = quoted(rows.get(failure?.id ?? id)?.title ?? item.title);
    const conflict = failure ? failure.code === 'CONFLICT' : error instanceof ConflictError;
    const reason = !conflict ? withoutAdvice(failure?.message ?? (error as Error).message) : undoes ? `${title} changed since.` : `${title} changed on disk. Try again.`;
    // `PARTIAL_WRITE`: a file is written and a later step failed. Siblings that got a place before a stop keep it: the item has not
    // moved, but something was written. Neither way may the message say that nothing changed.
    if (failure?.code === 'PARTIAL_WRITE' || (batch && batch.written.length > 0)) return { message: reason };
    return { message: `${undoes ? 'Nothing was undone.' : 'Nothing was changed.'} ${reason}` };
  } finally {
    commandsRunning.delete(id);
  }
}

/**
 * The place `at` (from 0) of the item among the `group` it was written in. Counted from the ask, not from the list: the siblings the
 * server gave a place before the item may reach the list after it. Once the group has other members, no place is named. The status is
 * named where the siblings have more than one: the places count those of one status.
 */
async function placed(item: Row, group: readonly Row[], at: number, etag: string, config: OrderConfig): Promise<string> {
  const { rows } = liveStore.getSnapshot();
  const now = rows.get(item.id);
  const members = new Set(group.map((row) => row.id));
  const after = now?.etag === etag ? siblingGroup(rows, now, config) : [];
  if (after.length !== group.length || !after.every((row) => members.has(row.id))) return `Moved ${quoted(item.title)}.`;
  const mixed = [...rows.values()].some((row) => (row.parentId ?? '') === (item.parentId ?? '') && row.status !== item.status);
  const status = mixed ? ` with status ${item.status}` : '';
  const parent = item.parentId ? `in ${quoted(await titleOf(item.parentId))}` : 'at the top level';
  return `Moved ${quoted(item.title)} to place ${at + 1} of ${group.length}${status} ${parent}.`;
}
