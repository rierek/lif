import type { MouseEvent } from 'react';

/** A plain click: the app answers it. One with a modifier or another button is the browser's (a new tab). */
export const isPlainClick = (event: MouseEvent) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** The click handler of a link that opens in the app. */
export const plainClick = (open: () => void) => (event: MouseEvent) => {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  open();
};
