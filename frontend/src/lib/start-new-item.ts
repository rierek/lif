import type { AnyRouter, HistoryState } from '@tanstack/react-router';
import { connection } from '@/lib/client';
import { WRITES_OFF } from '@/lib/connection';
import { OPENED_HERE } from '@/lib/history';
import { allowed } from '@/lib/interaction-core';
import { liveStore, type Row } from '@/lib/live-store';
import type { NewItemStart } from '@/lib/new-item';
import { addNotice } from '@/lib/notices';
import type { ViewSearch } from '@/lib/view-url';
import { workflowStore, type Workflow } from '@/lib/workflow';

// The ways to start a new item, behind "New item", "New child", the keys `n` and `c` and the palette. It loads with the first of them.

const place = (router: AnyRouter) => router.state.location as { pathname: string; search: ViewSearch };

/** The open form: a start with values goes into it, after "Discard changes?" when something is typed. `null` without a form. */
export const openForm: { take: ((what: NewItemStart, parent?: string) => void) | null } = { take: null };

/** The start of the form on this history entry. */
export const newItemStart = (state: HistoryState): NewItemStart => (state as { newItem?: NewItemStart }).newItem ?? {};

/**
 * Opens the form of a new item on the items page (over Start on Start): with `parent` as "New child" of it, else "New item" under the item the list is scoped
 * to, if any. An open form takes the focus instead, and the values of this start (it asks first when something is typed). While nothing
 * can be written it opens no form and says why.
 */
export function startNewItem(router: AnyRouter, parent?: string, start: NewItemStart = {}): void {
  const { pathname, search } = place(router);
  // From another page the list starts as it is; here its filters stay. Start keeps the form on its own page.
  const onStart = pathname.endsWith('/start');
  const here = pathname.endsWith('/items');
  const scope = here ? new URLSearchParams(search.view).get('scope') : null;
  const under = parent ?? scope ?? undefined;
  if (search.new) {
    if (parent !== undefined || start.title !== undefined) openForm.take?.({ ...start, child: parent !== undefined }, under);
    return document.querySelector<HTMLElement>('form[aria-label^="New "] input')?.focus();
  }
  const state = connection.getState();
  if (state !== 'live') return addNotice(WRITES_OFF[state]);
  void router.navigate({
    to: onStart ? '/start' : '/items',
    search: (prev: ViewSearch): ViewSearch => ({ ...((here || onStart) && prev), new: true, parent: under }),
    state: { ...OPENED_HERE, newItem: { ...start, child: parent !== undefined } } as HistoryState
  });
}

/** `true`, or why `row` takes no child: it is finished, or an item of its type can hold nothing (`childTypes`, the server's rule). */
export function childAllowed(row: Row, workflow: Workflow): true | string {
  const verdict = allowed('item.create', { status: row.status, finished: workflow.status(row.status).archive, container: false });
  if (verdict === true && workflow.type(row.type).childTypes?.length === 0) return `An item of type ${row.type} has no children.`;
  return verdict;
}

/** The keys of the interaction map: `n` a new item, `c` a child of the open item; where that cannot have one, the message region says why. */
export function startByKey(router: AnyRouter, key: string): void {
  if (key === 'n') return startNewItem(router);
  const { search } = place(router);
  const row = liveStore.getSnapshot().rows.get(search.item?.at(-1) ?? '');
  if (!row || search.new) return;
  const verdict = childAllowed(row, workflowStore.getSnapshot());
  if (verdict !== true) addNotice(verdict);
  else startNewItem(router, row.id);
}
