/**
 * The commands on items that write at once, with no dialog: each answers the sentence to show and, when it wrote, the way back.
 * A menu, the drawer and the palette ask for them through `ItemActionFlow`. Without React; loaded with the first command.
 */
import { ItemStateDocument, Placement } from '@/graphql/writes/generated';
import { arrived, departed, versioned } from '@/lib/arrived';
import { client } from '@/lib/client';
import { heldBack, holdUntilListed } from '@/lib/held-back';
import { commandsRunning } from '@/lib/item-off';
import { liveStore, type Row } from '@/lib/live-store';
import { BatchError, ConflictError, NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { siblingGroup, type OrderConfig } from '@/lib/order';
import { shortTitle } from '@/lib/palette';
import { undoWrite, writeItem } from '@/lib/palette-write';
import { withoutAdvice } from '@/lib/refusal';
import { itemWriter } from '@/lib/use-item-write';

/** What a command says. `undo` is there when it wrote and can be taken back; a refusal has none. */
export interface Said {
  message: string;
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

/** The finished items into the archive, in one call: one refusal moves none. */
export const archiveItems = (rows: readonly Row[]): Promise<Said> =>
  move(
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

async function move(targets: readonly Target[], archived: boolean, done: Done): Promise<Said> {
  const no = done === 'Restored' ? 'Nothing was undone.' : 'Nothing was changed.';
  for (const { id } of targets) {
    const held = heldBack(id);
    if (held) return { message: `${no} ${commandsRunning.has(id) ? 'A change of this item is still on its way.' : held}` };
  }
  /** The message for `written`, which holds the new versions, once the list shows them where they are now. */
  const moved = async (written: readonly { id: string; etag: string }[], rest = ''): Promise<Said> => {
    await (archived ? departed(written.map((item) => item.id)) : Promise.all(written.map((item) => arrived(item.id))));
    const now = written.map(({ id, etag }) => ({ id, etag, title: targets.find((target) => target.id === id)!.title }));
    const of = written.length < targets.length ? `${written.length} of ${targets.length} items` : named(now);
    return { message: `${done} ${of}.${rest}`, undo: done === 'Restored' ? undefined : () => move(now, !archived, 'Restored') };
  };
  targets.forEach(({ id }) => commandsRunning.add(id));
  try {
    return await moved(await mutator.updateItems(targets.map(({ id, etag }) => ({ id, etag, patch: { archived } }))));
  } catch (error) {
    if (error instanceof NoAnswerError) return { message: error.message };
    const failure = error instanceof BatchError ? error.failures[0] : undefined;
    const title = quoted((targets.find((target) => target.id === failure?.id) ?? targets[0]!).title);
    const conflict = failure ? failure.code === 'CONFLICT' : error instanceof ConflictError;
    const reason = conflict
      ? done === 'Restored'
        ? `${title} changed since.`
        : `${title} changed on disk. Try again.`
      : withoutAdvice(failure?.message ?? (error as Error).message);
    // A write that failed after others went through: those moved, and they can be taken back.
    if (error instanceof BatchError && error.written.length > 0) return await moved(error.written, ` ${reason}`);
    return { message: `${no} ${reason}` };
  } finally {
    targets.forEach(({ id }) => commandsRunning.delete(id));
  }
}

/** Where `moveItem` takes an item: to another place among its siblings, or under another parent (`null`: the top level). */
export type MoveTo = { position: Placement; anchorId?: string } | { parent: string | null };

/**
 * The write of a move, for a menu and the typed places of the palette. `ordered`: the screen shows the hand order; else the message of a new
 * place says that it does not.
 */
export async function moveItem(id: string, to: MoveTo, config: OrderConfig, ordered: boolean): Promise<Said> {
  const item = liveStore.getSnapshot().rows.get(id);
  if (!item) return { message: 'Nothing was changed. This item is not in the list any more.' };
  const held = heldBack(id);
  if (held) return { message: `Nothing was changed. ${commandsRunning.has(id) ? 'A change of this item is still on its way.' : held}` };
  return 'parent' in to ? reparent(item, to.parent) : place(item, to, config, ordered);
}

/** A new parent goes through the item writer, like every edit; the server clears the hand order, and Undo brings both back. */
async function reparent(item: Row, parent: string | null): Promise<Said> {
  const written = await holdUntilListed(item.id, () => writeItem(itemWriter, item, { parent: parent ?? '' }));
  if (!('version' in written)) return { message: written.again ? `Nothing was changed. ${quoted(item.title)} changed on disk. Try again.` : written.message };
  const under = parent === null ? undefined : (liveStore.getSnapshot().rows.get(parent)?.title ?? parent);
  return {
    message: under === undefined ? `Removed the parent of ${quoted(item.title)}.` : `Moved ${quoted(item.title)} to ${quoted(under)}.`,
    undo: async () => ({ message: await holdUntilListed(item.id, () => undoWrite(itemWriter, written, liveStore.getSnapshot().rows.get(item.id))) })
  };
}

/** One `placeItem`. `undoes` is the version an earlier place left: this one takes it back. */
async function place(item: Row, to: { position: Placement; anchorId?: string }, config: OrderConfig, ordered: boolean, undoes?: string): Promise<Said> {
  const { id } = item;
  const { rows } = liveStore.getSnapshot();
  const group = siblingGroup(rows, item, config);
  const before = group[group.findIndex((row) => row.id === id) - 1];
  commandsRunning.add(id);
  try {
    const { etag } = await mutator.placeItem(id, undoes ?? itemWriter.version(id) ?? item.etag, to.position, to.anchorId);
    await versioned(id, etag);
    if (undoes) return { message: `Restored ${quoted(item.title)}.` };
    const back = before ? { position: Placement.After, anchorId: before.id } : { position: Placement.First };
    return {
      message: (await placed(item, group, to, etag, config)) + (ordered ? '' : ' This view keeps its own order.'),
      undo: async () => {
        const now = liveStore.getSnapshot().rows.get(id);
        const held = heldBack(id);
        if (!now) return { message: `Nothing was undone. ${quoted(item.title)} changed since.` };
        return held ? { message: `Nothing was undone. ${held}` } : place(now, back, config, ordered, etag);
      }
    };
  } catch (error) {
    if (error instanceof NoAnswerError) return { message: error.message };
    const batch = error instanceof BatchError ? error : undefined;
    const failure = batch?.failures[0];
    const title = quoted(rows.get(failure?.id ?? id)?.title ?? item.title);
    const conflict = failure ? failure.code === 'CONFLICT' : error instanceof ConflictError;
    const reason = !conflict ? withoutAdvice(failure?.message ?? (error as Error).message) : undoes ? `${title} changed since.` : `${title} changed on disk. Try again.`;
    // Siblings that got a place before the stop keep it: the item has not moved, but something was written.
    if (batch && batch.written.length > 0) return { message: reason };
    return { message: `${undoes ? 'Nothing was undone.' : 'Nothing was changed.'} ${reason}` };
  } finally {
    commandsRunning.delete(id);
  }
}

/**
 * Where `to` took the item among the `group` it was written in. Counted from the ask, not from the list: the siblings the server
 * gave a place before the item may reach the list after it. Once the group has other members, no place is named.
 */
async function placed(item: Row, group: readonly Row[], to: { position: Placement; anchorId?: string }, etag: string, config: OrderConfig): Promise<string> {
  const { rows } = liveStore.getSnapshot();
  const now = rows.get(item.id);
  const members = new Set(group.map((row) => row.id));
  const after = now?.etag === etag ? siblingGroup(rows, now, config) : [];
  if (after.length !== group.length || !after.every((row) => members.has(row.id))) return `Moved ${quoted(item.title)}.`;
  const from = group.findIndex((row) => row.id === item.id);
  const anchor = group.filter((row) => row.id !== item.id).findIndex((row) => row.id === to.anchorId);
  const at = { FIRST: 0, UP: from - 1, DOWN: from + 1, LAST: group.length - 1, BEFORE: anchor, AFTER: anchor + 1 }[to.position];
  let parent = 'at the top level';
  if (item.parentId) {
    // The list does not hold an archived parent: the server names it.
    const title = rows.get(item.parentId)?.title ?? (await client.query(ItemStateDocument, { id: item.parentId }).toPromise()).data?.item?.title;
    parent = `in ${quoted(title ?? item.parentId)}`;
  }
  return `Moved ${quoted(item.title)} to place ${at + 1} of ${group.length} ${parent}.`;
}
