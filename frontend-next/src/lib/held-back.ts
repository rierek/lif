import { commandsRunning, FORM_FIRST, itemOffs } from '@/lib/item-off';
import { itemWriter } from '@/lib/use-item-write';

/** Why the item takes no write now: one is on its way, or its open drawer holds a change. */
export const heldBack = (id: string) => (commandsRunning.has(id) || itemWriter.view(id).state === 'saving' ? 'Saving…' : (itemOffs.get(id) ?? (itemWriter.unsaved(id) ? FORM_FIRST : undefined)));
