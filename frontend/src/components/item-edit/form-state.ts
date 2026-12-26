import type { DisabledReason } from '@/lib/use-item-write';

/** What the foot of the edit form says about it. */
export interface FormFacts {
  /** The sign-in ended: the page notice says it, and the foot says nothing beside it. */
  signedOut?: boolean;
  /** The form holds what it held when the page ended. */
  restored?: boolean;
  /** Why the item takes no write now (`useItemWrite`), or `null`. */
  reason: DisabledReason;
  /** A save of the form or a one-click status write runs. */
  saving: boolean;
  /** The person asked to leave while it runs: the form closes after the answer. */
  leaving?: boolean;
  /** The server takes unusually long to answer the save. */
  slow?: boolean;
  /** The last save of the form got no answer: it may have been written. */
  unanswered?: boolean;
  /** The refusal came after the change was written: a later step failed. */
  inPart?: boolean;
  /** The server refused the last save of the form. */
  refused: boolean;
  /** The title is blank. */
  titleEmpty: boolean;
  /** The text of the item on disk is still loading. */
  textLoading?: boolean;
  /** The form holds a change the server does not have. */
  dirty: boolean;
  /** Mod+S just saved, and nothing changed since. */
  saved: boolean;
}

export interface FormState {
  /** The state line at the left of the foot. */
  line: string;
  /** The line has the link "Show message" to the banner or message above the fields. */
  message: boolean;
  saveOff: boolean;
}

/** The head of what is said about a change that is written while a later step failed. */
export const SAVED_IN_PART = 'Saved, but a later step failed.';
export const RESTORED = 'Your unsaved text is back. Not saved.';

const state = (line: string, saveOff = false, message = false): FormState => ({ line, message, saveOff });

/** The state line and whether Save is off: the first matching row of the design's table of states wins. */
export function formState({ signedOut = false, reason, saving, leaving = false, slow = false, unanswered = false, refused, inPart = false, titleEmpty, textLoading = false, dirty, saved, restored = false }: FormFacts): FormState {
  if (signedOut) return state('', true);
  if (reason === 'not-live' && dirty) return state('This item is no longer in the list.', true, true);
  // Save stays on: the person signs in again elsewhere, then saves; a reload of the page would cost the typed text.
  if (reason === 'read-only') return state('The server refuses changes. Save tries again.');
  if (reason === 'stale') return state('The list may be out of date. Changes are paused.', true);
  if (saving && slow) return state('No answer from the server yet.', true);
  if (reason === 'waiting') return state('Still waiting for the server.', true);
  if (saving) return state(leaving ? 'Saving. The form closes after the answer.' : 'Saving', true);
  if (reason === 'conflict') return state('Changed on disk, not saved.', true, true);
  if (unanswered) return state('No answer from the server.', false, true);
  if (refused) return state(inPart ? SAVED_IN_PART : 'Not saved.', false, true);
  if (titleEmpty) return state('The title is empty.', true);
  if (textLoading) return state('Loading the current text', true);
  if (dirty) return state(restored ? RESTORED : 'Not saved');
  return state(saved ? 'Saved' : 'No changes');
}
