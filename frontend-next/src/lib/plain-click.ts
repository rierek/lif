import type { MouseEvent } from 'react';

/** The click handler of a link that opens in the app: a plain click runs `open`, one with a modifier or another button is the browser's (a new tab). */
export const plainClick = (open: () => void) => (event: MouseEvent) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  open();
};
