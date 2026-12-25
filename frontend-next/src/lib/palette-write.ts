import { inverseChanges } from '@/components/bulk/undo';
import { FORM_FIRST } from './item-off';
import { applyPatch, type ItemWriter } from './item-write';
import type { ItemPatch, Row } from './live-store';
import { NoAnswerError } from './mutate';
import { withoutAdvice } from './refusal';

/** A write of the palette that went through: what the item was, the change, and the version it left. */
export interface Written {
  before: Row;
  patch: ItemPatch;
  version: string;
}

export interface NotWritten {
  /** What to show; it never says that nothing was saved when no answer came. */
  message: string;
  /** The item changed meanwhile: sending the same change again writes it on the new version. */
  again: boolean;
}

/**
 * One change of one item through the item writer, so it takes the version check and shows like every other edit. A refused change is
 * dropped from the writer; nothing is sent a second time by itself.
 */
export async function writeItem(writer: ItemWriter, before: Row, patch: ItemPatch): Promise<Written | NotWritten> {
  const { id } = before;
  const state = writer.view(id).state;
  if (state === 'saving') return { message: 'Nothing was changed. A change of this item is still on its way.', again: true };
  if (state === 'conflict') return { message: 'Nothing was changed. This item changed on disk. Choose Reload or Keep mine first.', again: false };
  // The draft holds what a form has typed and not saved: a save of this change would send that with it.
  if (writer.unsaved(id)) return { message: `Nothing was changed. ${FORM_FIRST}`, again: false };
  const shown = applyPatch(before, writer.pending(id));
  writer.edit(id, patch);
  try {
    await writer.save(id, { keepOnRefusal: true });
  } catch (error) {
    writer.dismiss(id);
    const { message } = error as Error;
    return { message: error instanceof NoAnswerError ? message : `Nothing was changed. ${withoutAdvice(message)}`, again: false };
  }
  if (writer.view(id).state === 'conflict') {
    writer.dismiss(id);
    return { message: 'Nothing was changed. The item changed on disk.', again: true };
  }
  return { before: shown, patch, version: writer.version(id)! };
}

/** Writes the former values back, unless the item changed since; the sentence to show. */
export async function undoWrite(writer: ItemWriter, { before, patch, version }: Written, row: Row | undefined): Promise<string> {
  const changed = `Nothing was undone. “${before.title}” changed since.`;
  if (!row || writer.version(before.id) !== version) return changed;
  const [inverse] = inverseChanges([before], [{ ...applyPatch(before, patch), etag: version }]);
  if (!inverse) return changed;
  const done = await writeItem(writer, row, inverse.patch);
  if ('version' in done) return `Restored “${before.title}”.`;
  return done.again ? changed : done.message;
}
