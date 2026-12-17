import type { HistoryState, RouterHistory } from '@tanstack/react-router';

/** The state of the entry an open pushes. A switch to another item or a close replaces; neither sets it. */
/** Set on the entry an open of the item drawer pushed: the entry below it is the page without the drawer. */
export const OPENED_HERE = { itemOpenedHere: true } as HistoryState;

/**
 * How a close undoes the open: one step back when this page pushed the entry (the entry below is the page as it was),
 * a replace when the page loaded with `item` in its first entry or a view change replaced the marked entry.
 */
export function closeStep(history: Pick<RouterHistory, 'location'>): 'back' | 'replace' {
  return (history.location.state as { itemOpenedHere?: boolean }).itemOpenedHere ? 'back' : 'replace';
}
