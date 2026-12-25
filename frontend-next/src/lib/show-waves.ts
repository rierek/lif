import type { AnyRouter } from '@tanstack/react-router';
import { liveStore } from '@/lib/live-store';
import { addNotice } from '@/lib/notices';
import { scopableIds } from '@/lib/scope';
import { wavesSearch, type ViewSearch } from '@/lib/view-url';

/** The item under `from`: the card of Waves or the row of a list or tree that holds it. */
export function itemAt(from: Element | null): string | null {
  const card = from?.closest('[data-wave-card]');
  if (card) return card.getAttribute('data-wave-card');
  const row = from?.closest('[role="grid"] tr, [role="treegrid"] [role="row"]');
  return row?.querySelector('[data-id]')?.getAttribute('data-id') ?? row?.getAttribute('data-key') ?? null;
}

/**
 * Opens the waves of item `id`: the Items page with the view Waves and the item as its root, search and filters gone. One step of the
 * history, so Back returns to the view before. An item without children has no waves: a notice says so.
 */
export function showWaves(router: AnyRouter, id: string): Promise<void> | void {
  if (!scopableIds(liveStore.getSnapshot().rows.values()).has(id)) return addNotice('This item has no children.');
  return router.navigate({ to: '/items', search: (prev: ViewSearch) => ({ ...wavesSearch(prev, id), item: prev.item }), state: () => ({}) });
}

/** `W`: the waves of the focused card or row, else of the item in the drawer, else of the scope. Checked rows play no part. */
export function showWavesByKey(router: AnyRouter): void {
  const { item, view } = router.state.location.search as ViewSearch;
  const top = item?.at(-1) ?? null;
  const from = document.activeElement;
  const id = (from?.closest('[data-swipe-direction]') ? top : itemAt(from)) ?? top ?? new URLSearchParams(view).get('scope');
  if (id) void showWaves(router, id);
}
