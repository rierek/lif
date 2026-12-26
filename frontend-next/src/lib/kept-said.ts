import type { Said } from '@/lib/item-commands';

/** A message that goes along to another page ("Open archive"), with the items it speaks of and its Undo. */
export interface KeptSaid {
  said: Said;
  ids: readonly string[];
}

let kept: KeptSaid | undefined;
export const keepSaid = (message: KeptSaid): void => void (kept = message);
/** The message kept by the page that was left, once. */
export function takeKeptSaid(): KeptSaid | undefined {
  const message = kept;
  kept = undefined;
  return message;
}
