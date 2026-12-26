import type { AnyRouter } from '@tanstack/react-router';
import { targetAt } from './action-target';
import { connection } from './client';
import { requestEdit } from './edit-request';
import { heldBack } from './held-back';
import { editTarget } from './interactions';
import { liveStore } from './live-store';
import { focusMain } from './use-return-focus';
import { readPage, withPage, type ItemsView, type ViewSearch } from './view-url';

const PAGES = ['/items', '/archive', '/start', '/problems'];

/** The edit form of item `id`: in the open drawer, else the items page opens it. */
export function openEdit(router: AnyRouter, id: string): void {
  requestEdit(id);
  const { pathname } = router.state.location;
  if (!PAGES.some((page) => pathname.endsWith(page))) void router.navigate({ to: '/items' });
  // With the form of this item open, the focus goes back into it.
  else if (openItems(router)?.at(-1) === id) requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-swipe-direction] form input')?.focus());
}

/** The items open in the drawer, the top one last. */
function openItems(router: AnyRouter): readonly string[] | undefined {
  const search: ViewSearch = router.state.location.search;
  return search.item;
}

/** `e`: the edit form of the one item in front of the person. `false`: there is none that takes a change now. */
export function editByKey(router: AnyRouter): boolean {
  const { rows } = liveStore.getSnapshot();
  const id = editTarget(targetAt(document.activeElement, openItems(router), rows), connection.getState() === 'live', (of) => !rows.has(of) || heldBack(of));
  if (id) openEdit(router, id);
  return id !== undefined;
}

/** The Items page in another view, as one Back step, with search, filters, sort, scope and the open item as they are. */
export const toView = (router: AnyRouter, view: ItemsView) => router.navigate({ to: '.', search: (prev: ViewSearch) => withPage(prev, { ...readPage(prev), view }), state: () => ({}) });

/** `L` and `M`: the Items page in that view; from another page, the plain view. The focus goes to the first row, unless a later key (`turn`, `endFocusMain`) has sent it elsewhere. */
export function showView(router: AnyRouter, view: Extract<ItemsView, 'list' | 'roadmap'>, turn: number): void {
  const shown = router.state.location.pathname.endsWith('/items') ? toView(router, view) : router.navigate({ to: '/items', search: view === 'roadmap' ? { view: 'view=roadmap' } : {} });
  void shown.then(() => focusMain(turn));
}
