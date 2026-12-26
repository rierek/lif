import type { AnyRouter } from '@tanstack/react-router';
import { targetAt } from './action-target';
import { connection } from './client';
import { requestEdit } from './edit-request';
import { heldBack } from './held-back';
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
  const target = targetAt(document.activeElement, openItems(router), rows);
  const ids = target.kind === 'item' ? [target.id] : target.kind === 'selection' ? target.ids : [];
  const id = ids.length === 1 ? ids[0]! : undefined;
  if (!id || !rows.has(id) || connection.getState() !== 'live' || heldBack(id)) return false;
  openEdit(router, id);
  return true;
}

/** `L` and `M`: the Items page in that view, with its search and filters; from another page, the plain view. */
export function showView(router: AnyRouter, view: Extract<ItemsView, 'list' | 'roadmap'>): void {
  if (router.state.location.pathname.endsWith('/items'))
    void router.navigate({ to: '.', search: (prev: ViewSearch) => withPage(prev, { ...readPage(prev), view }), state: () => ({}) }).then(focusMain);
  else void router.navigate({ to: '/items', search: view === 'roadmap' ? { view: 'view=roadmap' } : {} }).then(focusMain);
}
