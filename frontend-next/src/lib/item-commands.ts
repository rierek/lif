/**
 * The commands on items that write at once, with no dialog: each answers the sentence to show and, when it wrote, the way back.
 * A menu, the drawer and the palette ask for them through `ItemActionFlow`. Without React; loaded with the first command.
 */
import { ItemStateDocument } from '@/graphql/writes/generated';
import { arrived, departed } from '@/lib/arrived';
import { client } from '@/lib/client';
import { heldBack } from '@/lib/held-back';
import { commandsRunning } from '@/lib/item-off';
import { liveStore, type ItemPatch, type Row } from '@/lib/live-store';
import { BatchError, ConflictError, NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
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
 * "Remove all": the links that are not needed out of every file that declares one, in one call, so one refusal moves none. `count`
 * is the number of links, `back` the change that restores what `patch` takes out.
 */
export async function removeLinks(changes: readonly { row: Row; patch: ItemPatch; back: ItemPatch }[], count: number): Promise<Said> {
  const held = changes.find(({ row }) => heldBack(row.id));
  if (held) return { message: `Nothing was changed. ${heldBack(held.row.id)}` };
  const links = `${count} link${count === 1 ? '' : 's'}`;
  const write = async (items: readonly { id: string; etag: string; patch: ItemPatch }[], said: string, no: string, undo?: (written: readonly { id: string; etag: string }[]) => Promise<Said>): Promise<Said> => {
    items.forEach(({ id }) => commandsRunning.add(id));
    try {
      const written = await mutator.updateItems(items.slice(0, 5_000));
      return { message: said, undo: undo && (() => undo(written)) };
    } catch (error) {
      if (error instanceof NoAnswerError) return { message: error.message };
      const failure = error instanceof BatchError ? error.failures[0] : undefined;
      const row = changes.find(({ row }) => row.id === failure?.id)?.row;
      const conflict = failure ? failure.code === 'CONFLICT' : error instanceof ConflictError;
      const title = row ? quoted(row.title) : 'An item';
      return { message: `${no} ${conflict ? `${title} changed on disk. Try again.` : withoutAdvice(failure?.message ?? (error as Error).message)}` };
    } finally {
      items.forEach(({ id }) => commandsRunning.delete(id));
    }
  };
  return write(
    changes.map(({ row, patch }) => ({ id: row.id, etag: itemWriter.version(row.id) ?? row.etag, patch })),
    `Removed ${links}.`,
    'Nothing was changed.',
    (written) =>
      write(
        written.map(({ id, etag }) => ({ id, etag, patch: changes.find(({ row }) => row.id === id)!.back })),
        `Restored ${links}.`,
        'Nothing was undone.'
      )
  );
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
    // The Undo of an Unarchive: "Restored" would not say where the item is now.
    const what = done === 'Restored' && archived ? `Archived ${of} again` : `${done} ${of}`;
    return {
      message: `${what}.${rest}`,
      open: done === 'Archived' ? { label: 'Open archive', reveal: now[0]!.id } : undefined,
      undo: done === 'Restored' ? undefined : () => move(now, !archived, 'Restored')
    };
  };
  targets.forEach(({ id }) => commandsRunning.add(id));
  try {
    return await moved(await mutator.updateItems(targets.map(({ id, etag }) => ({ id, etag, patch: { archived } }))));
  } catch (error) {
    if (error instanceof NoAnswerError) return { message: error.message };
    const failure = error instanceof BatchError ? error.failures[0] : undefined;
    const target = targets.find((target) => target.id === failure?.id) ?? targets[0]!;
    const title = quoted(target.title);
    const conflict = failure ? failure.code === 'CONFLICT' : error instanceof ConflictError;
    const taken = failure?.takenPath;
    const reason = taken
      ? `${title} was not ${archived ? 'archived' : 'unarchived'}: ${archived ? 'the archive' : 'the items folder'} already has a file with its name. Rename or remove that file, then try again.`
      : conflict
        ? done === 'Restored'
          ? `${title} changed since.`
          : `${title} changed on disk. Try again.`
        : withoutAdvice(failure?.message ?? (error as Error).message);
    // A write that failed after others went through: those moved, and they can be taken back.
    if (error instanceof BatchError && error.written.length > 0) return await moved(error.written, ` ${reason}`);
    // A refused Undo of an Archive: where the item is, said only when the server confirms it.
    const still =
      done === 'Restored' &&
      !archived &&
      targets.length === 1 &&
      (await client.query(ItemStateDocument, { id: target.id }, { requestPolicy: 'network-only' }).toPromise()).data?.item?.archived === true;
    return {
      message: `${taken ? '' : `${no} `}${reason}${still ? ' It is still archived.' : ''}`,
      detail: taken,
      open: still ? { label: 'Open', item: target.id } : undefined
    };
  } finally {
    targets.forEach(({ id }) => commandsRunning.delete(id));
  }
}
