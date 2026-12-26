import { versioned } from '@/lib/arrived';
import { commandsRunning, FORM_FIRST, itemOffs, subscribeCommands } from '@/lib/item-off';
import { itemWriter } from '@/lib/use-item-write';

/** Why the item takes no write now: one is on its way, or its open drawer holds a change. */
export const heldBack = (id: string) => (commandsRunning.has(id) || itemWriter.view(id).state === 'saving' ? 'Saving…' : (itemOffs.get(id) ?? (itemWriter.unsaved(id) ? FORM_FIRST : undefined)));

/** Tells `listener` when what `heldBack` answers may have changed by a write; the reasons of an open drawer come with its page. */
export function subscribeHeld(listener: () => void): () => void {
  const stops = [subscribeCommands(listener), itemWriter.subscribe(listener)];
  return () => stops.forEach((stop) => stop());
}

/** Runs `write` and holds the item until the list has the version it left: before that a command would read the old siblings. */
export async function holdUntilListed<T>(id: string, write: () => Promise<T>): Promise<T> {
  commandsRunning.add(id);
  try {
    const result = await write();
    const version = itemWriter.version(id);
    if (version) await versioned(id, version);
    return result;
  } finally {
    commandsRunning.delete(id);
  }
}
