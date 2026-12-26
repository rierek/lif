// The ways into Waves. Loaded with the first of them, so they stay out of the first load.
import type { AnyRouter } from '@tanstack/react-router';
import { ItemStateDocument } from '@/graphql/writes/generated';
import { client } from '@/lib/client';
import { liveStore } from '@/lib/live-store';
import { addNotice } from '@/lib/notices';
import { scopableIds } from '@/lib/scope';
import type { ViewSearch } from '@/lib/view-url';

/** The view of `search` without search, filters, Ready and the open saved view; the sort, the columns and the settings of the views stay. */
export const unnarrowed = (search: ViewSearch): URLSearchParams => {
  const params = new URLSearchParams(search.view ?? '');
  for (const key of [...params.keys()]) if (/^(q|ready|blocked|blocking|saved|[fx]\..*)$/.test(key)) params.delete(key);
  return params;
};

/**
 * The view of the waves of item `root`: the Waves view with it as scope. Search, filters, Ready and the open saved view go; the sort,
 * the columns and the settings of the views stay for the way back to them.
 */
export const wavesSearch = (search: ViewSearch, root: string): ViewSearch => {
  const params = unnarrowed(search);
  params.set('view', 'waves');
  params.set('scope', root);
  return { ...search, view: params.toString() };
};

/** The item under `from`: the card of Waves or of the Board, or the row of a list or tree that holds it. */
export function itemAt(from: Element | null): string | null {
  const card = from?.closest('[data-wave-card]');
  if (card) return card.getAttribute('data-wave-card');
  const onBoard = from?.closest('[data-board-item]');
  if (onBoard) return onBoard.getAttribute('data-board-item');
  const row = from?.closest('[role="grid"] tr, :is([role="grid"], [role="treegrid"]) [role="row"]');
  return row?.querySelector('[data-id]')?.getAttribute('data-id') ?? row?.getAttribute('data-key') ?? null;
}

/** Asked of the server, for an item the list does not hold. Without an answer the board opens and says itself what it cannot show. */
async function hasChildren(id: string): Promise<boolean> {
  const { data, error } = await client.query(ItemStateDocument, { id }, { requestPolicy: 'network-only' }).toPromise();
  return error !== undefined || (data?.item?.children.length ?? 0) > 0;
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
 * history, so Back returns to the view before. An item without children has no waves: a notice says so. An item that is in no list
 * (archived) has children in none either: the server says whether it has some, and the board shows them.
 */
export async function showWaves(router: AnyRouter, id: string): Promise<void> {
  const { rows } = liveStore.getSnapshot();
  if (!scopableIds(rows.values()).has(id) && (rows.has(id) || !(await hasChildren(id)))) return addNotice('This item has no children.');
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
