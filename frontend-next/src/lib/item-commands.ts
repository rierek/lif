/**
 * The commands on items that write at once, with no dialog: each answers the sentence to show and, when it wrote, the way back.
 * A menu, the drawer and the palette ask for them through `ItemActionFlow`. Without React; loaded with the first command.
 */
import { ItemStateDocument } from '@/graphql/writes/generated';
import { arrived, departed } from '@/lib/arrived';
import { client } from '@/lib/client';
import { heldBack } from '@/lib/held-back';
import { commandsRunning } from '@/lib/item-off';
import type { Row } from '@/lib/live-store';
import { BatchError, ConflictError, NoAnswerError } from '@/lib/mutate';
import { mutator } from '@/lib/mutator';
import { shortTitle } from '@/lib/palette';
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
