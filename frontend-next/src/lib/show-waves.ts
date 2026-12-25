// The ways into Waves. Loaded with the first of them, so they stay out of the first load.
import type { AnyRouter } from '@tanstack/react-router';
import { liveStore } from '@/lib/live-store';
import { addNotice } from '@/lib/notices';
import { scopableIds } from '@/lib/scope';
import type { ViewSearch } from '@/lib/view-url';

/**
 * The view of the waves of item `root`: the Waves view with it as scope. Search, filters, Ready and the open saved view go; the sort,
 * the columns and the settings of the views stay for the way back to them.
 */
export const wavesSearch = (search: ViewSearch, root: string): ViewSearch => {
  const params = new URLSearchParams(search.view ?? '');
  for (const key of [...params.keys()]) if (/^(q|ready|blocked|blocking|saved|[fx]\..*)$/.test(key)) params.delete(key);
  params.set('view', 'waves');
  params.set('scope', root);
  return { ...search, view: params.toString() };
};

/** The item under `from`: the card of Waves or the row of a list or tree that holds it. */
export function itemAt(from: Element | null): string | null {
  const card = from?.closest('[data-wave-card]');
  if (card) return card.getAttribute('data-wave-card');
  const row = from?.closest('[role="grid"] tr, [role="treegrid"] [role="row"]');
  return row?.querySelector('[data-id]')?.getAttribute('data-id') ?? row?.getAttribute('data-key') ?? null;
}

/** The key or menu that asked leaves with the old view: once the board is there, its current card takes the focus nothing else took. */
function focusCard(tries = 60) {
  requestAnimationFrame(() => {
    const at = document.activeElement;
    const card = document.querySelector<HTMLElement>('[data-wave-card][tabindex="0"]');
    if (card && (at === null || at === document.body || !at.isConnected)) card.focus();
    else if (tries > 0) focusCard(tries - 1);
  });
}

/**
 * Opens the waves of item `id`: the Items page with the view Waves and the item as its root, search and filters gone. One step of the
 * history, so Back returns to the view before. An item without children has no waves: a notice says so. Of an archived item, which is
 * in no list, the menu that asks knows the children; the board shows them.
 */
export function showWaves(router: AnyRouter, id: string): Promise<void> | void {
  const { rows } = liveStore.getSnapshot();
  if (rows.has(id) && !scopableIds(rows.values()).has(id)) return addNotice('This item has no children.');
  return router.navigate({ to: '/items', search: (prev: ViewSearch) => ({ ...wavesSearch(prev, id), item: prev.item }), state: () => ({}) }).then(() => focusCard());
}

/** `W`: the waves of the focused card or row, else of the item in the drawer, else of the scope. Checked rows play no part. */
export function showWavesByKey(router: AnyRouter): void {
  const { item, view } = router.state.location.search as ViewSearch;
  const top = item?.at(-1) ?? null;
  const from = document.activeElement;
  const id = (from?.closest('[data-swipe-direction]') ? top : itemAt(from)) ?? top ?? new URLSearchParams(view).get('scope');
  if (id) void showWaves(router, id);
}
