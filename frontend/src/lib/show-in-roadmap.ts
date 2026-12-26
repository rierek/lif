// "Show in Roadmap" (the item menus, the palette). Loaded with the first use, so it stays out of the first load.
import type { AnyRouter, HistoryState } from '@tanstack/react-router';
import { liveStore } from '@/lib/live-store';
import { unnarrowed } from '@/lib/show-waves';
import { readPage, withPage, type ViewSearch } from '@/lib/view-url';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** When "Show in Roadmap" asked for the item of `reveal`: asked again, the tree shows it again. */
    revealAt?: number;
  }
}

/** The plain Roadmap for item `search`: nothing narrows it, the drawer is closed, "Hide done" stays only where the item stays. */
export const roadmapSearch = (search: ViewSearch, hides: boolean): ViewSearch => {
  const params = unnarrowed(search);
  params.delete('scope');
  const next = { view: params.toString() };
  const page = readPage(next);
  return withPage(next, { ...page, view: 'roadmap', hideDone: page.hideDone && !hides });
};

/**
 * Opens the whole Roadmap at item `id`, as one step of the history: the tree unfolds its way and the item itself, and focuses it
 * (`roadmap-view.tsx` reads `reveal`). `closed` says whether a status is finished: "Hide done" goes off when it would hide the item.
 */
export function showInRoadmap(router: AnyRouter, id: string, closed: (status: string) => boolean): Promise<void> {
  const { rows } = liveStore.getSnapshot();
  const seen = new Set<string>();
  let hides = false;
  for (let row = rows.get(id); row && !seen.has(row.id); row = row.parentId ? rows.get(row.parentId) : undefined) {
    seen.add(row.id);
    hides ||= closed(row.status);
  }
  return router.navigate({
    to: '/items',
    search: (prev: ViewSearch) => roadmapSearch(prev, hides),
    state: { reveal: id, revealAt: Date.now() } as HistoryState
  });
}
