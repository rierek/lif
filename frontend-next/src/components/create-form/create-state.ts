/** How the form of a new item stands. */
export interface CreateFacts {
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

/** The server's refusal in the words of the form; other clients read the server's text. */
export function refusalText(message: string): string {
  const allowed = /^prefix .* is not configured:.*\(allowed: \[(.*)\]\)/.exec(message)?.[1];
  if (allowed !== undefined) return `Not an allowed prefix. Allowed: ${allowed.replaceAll('"', '').replaceAll(' ', ', ')}`;
  if (message.includes('would create cycle')) return `${message}. Remove it from Blocked by or Blocking.`;
  return message;
}

const state = (line: string, off = false, message = false, again = false): CreateState => ({ line, off, message, again });

/** The state line and whether Create is off: the first matching row wins. */
export function createState({ connection, sending, unanswered, refused, titleEmpty }: CreateFacts): CreateState {
  if (sending) return state('Creating', true, false, unanswered);
  if (connection === 'stale') return state('The list may be out of date. Changes are paused.', true, unanswered || refused, unanswered);
  if (connection === 'read-only') return state('The server refuses changes. Create tries again.', titleEmpty, refused, unanswered);
  if (unanswered) return state('No answer from the server.', titleEmpty, true, true);
  if (titleEmpty) return state('Enter a title to create the item.', true, refused);
  return refused ? state('Not created.', false, true) : state('');
}
