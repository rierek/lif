import { RESTORED } from '@/components/item-edit/form-state';

/** How the form of a new item stands. */
export interface CreateFacts {
  /** The sign-in ended: the page notice says it, and the foot says nothing beside it. */
  signedOut?: boolean;
  /** The form holds what it held when the page ended. */
  restored?: boolean;
  /** Why the server takes no write now, or `null`; `read-only` leaves Create on, so it can be tried after signing in. */
  connection: 'stale' | 'read-only' | null;
  /** A create is on its way. */
  sending: boolean;
  /** The last create got no answer: the item may exist. */
  unanswered: boolean;
  /** The server refused the last create. */
  refused: boolean;
  titleEmpty: boolean;
}

export interface CreateState {
  /** The state line at the left of the foot. */
  line: string;
  /** The line has the link "Show message". */
  message: boolean;
  off: boolean;
  /** Creating now is a second try after a missing answer: only a press of the button does it. */
  again: boolean;
}

const state = (line: string, off = false, message = false, again = false): CreateState => ({ line, off, message, again });

/** The state line and whether Create is off: the first matching row wins. */
export function createState({ signedOut = false, connection, sending, unanswered, refused, titleEmpty, restored = false }: CreateFacts): CreateState {
  if (signedOut) return state('', true);
  if (sending) return state('Creating', true, false, unanswered);
  if (connection === 'stale') return state('The list may be out of date. Changes are paused.', true, unanswered || refused, unanswered);
  if (connection === 'read-only') return state('The server refuses changes. Create tries again.', titleEmpty, refused, unanswered);
  if (unanswered) return state('No answer from the server.', titleEmpty, true, true);
  if (titleEmpty) return state(restored ? 'Your unsaved text is back. Enter a title to create the item.' : 'Enter a title to create the item.', true, refused);
  return refused ? state('Not created.', false, true) : state(restored ? RESTORED : '');
}
