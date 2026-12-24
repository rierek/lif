// The saved views of the project as the UI holds them: one set for the sidebar, the title line and the phone sheet. It loads with the
// first part that shows views, again when the window gets the focus back or the connection returns (views.yml has no change signal),
// and it is written as one whole against the version read. The writes load on the first save.
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { ViewsDocument } from '@/graphql/views/generated';
import { client, connection } from '@/lib/client';
import { openSearch, queryOf, sameList, type SavedView } from '@/lib/saved-views';
import { readPage, type ViewSearch } from '@/lib/view-url';

export interface ViewsState {
  /** `null` until the first answer, and while the views cannot be read. */
  views: readonly SavedView[] | null;
  home: string | null;
  version: string;
  /** Why the views cannot be read, in the server's words. */
  error: string | null;
  /** Counts the loads that found another version than the one held: a change made elsewhere. */
  elsewhere: number;
  /** Read since the first part showed views again: only then is a view the address names and the list lacks really gone. */
  fresh: boolean;
}

let state: ViewsState = { views: null, home: null, version: '', error: null, elsewhere: 0, fresh: false };
/** Writes started and answered: a load that overlaps one may hold the older set and is dropped. */
let writes = 0;
const listeners = new Set<() => void>();
let stop = () => {};

function publish(next: Partial<ViewsState>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

/** Reads the views. `quiet`: a change found now is not news (a write just met it and says so itself). */
export async function loadViews(quiet = false): Promise<void> {
  const before = writes;
  const { data, error } = await client.query(ViewsDocument, {}, { requestPolicy: 'network-only' }).toPromise();
  if (before !== writes) return;
  if (data) {
    const { views, home, version } = data.views;
    const changed = !quiet && state.views !== null && version !== state.version;
    publish({ views, home, version, error: null, fresh: true, elsewhere: state.elsewhere + (changed ? 1 : 0) });
  } else if (error && (error.graphQLErrors.length > 0 || state.views === null)) {
    // A file the server cannot read is said; a server that is away keeps the last views.
    publish({ views: null, error: error.graphQLErrors[0]?.message ?? error.message });
  }
}

/** The views as they are now, for an action that runs later than the render that offered it (Undo). */
export const currentViews = () => state.views ?? [];

/** Replaces the views. A conflict reloads them before it is thrown. */
export async function writeViews(views: readonly SavedView[]): Promise<void> {
  // The caller built its list from this state just now: the version and the home page go with it, before anything is waited for.
  // A reload that answers meanwhile would pair the older list with its newer version, and the server would take it.
  const { views: held, version, home } = state;
  if (held === null) throw new Error('The views are not loaded.');
  writes++;
  try {
    const { mutator } = await import('@/lib/mutator');
    const set = await mutator.setViews(version, [...views], home);
    writes++;
    publish({ views: set.views, home: set.home, version: set.version, error: null });
  } catch (error) {
    // By name: the class lives with the writes, which this module must not pull in.
    if ((error as Error).name === 'ConflictError') await loadViews(true);
    throw error;
  }
}

/** Loads now and watches for the two signals to load again. Returns the stop. */
function start(): () => void {
  void loadViews();
  const reload = () => void loadViews();
  window.addEventListener('focus', reload);
  let wasLive = connection.getState() !== 'stale';
  let lost = false;
  const unwatch = connection.subscribe(() => {
    if (connection.getState() === 'stale') {
      lost ||= wasLive;
      return;
    }
    // The first connection only retries a load that failed.
    if (lost || state.error !== null) reload();
    wasLive = true;
    lost = false;
  });
  return () => {
    window.removeEventListener('focus', reload);
    unwatch();
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) stop = start();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stop();
    // Held for the next one to show, so the title does not flash; it may be old by then.
    state = { ...state, fresh: false };
  };
}

export function useViews(): ViewsState {
  return useSyncExternalStore(subscribe, () => state);
}

/** The views, the one the address names (`saved=<id>`), whether the list differs from it, and how to open one. */
export function useOpenView() {
  const views = useViews();
  const search: ViewSearch = useSearch({ strict: false });
  const navigate = useNavigate();
  const savedId = readPage(search).saved;
  const view = views.views?.find((v) => v.id === savedId);
  const open = (target: SavedView) => void navigate({ to: '/items', search: { view: openSearch(target) } });
  return { ...views, search, savedId, view, open, changed: view !== undefined && !sameList(queryOf(search), view.query) };
}

/** Where a digit is text or a choice in a list, not the way to a view. */
const OWN_KEYS = 'textarea, select, input:not([type=checkbox], [type=radio], [type=button]), [contenteditable]:not([contenteditable=false]), [role=menu], [role=listbox]';

/** The digits `1` to `9` open the view at that place. Each part that shows views calls it; the first listener takes the key. */
export function useViewKeys(): void {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !/^[1-9]$/.test(event.key)) return;
      // A modal dialog or sheet marks what it covers as inert: the keys are then its own.
      if ((event.target as Element).closest(OWN_KEYS) || document.querySelector('[data-base-ui-inert]')) return;
      const view = state.views?.[Number(event.key) - 1];
      if (!view) return;
      event.preventDefault();
      void navigate({ to: '/items', search: { view: openSearch(view) } });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [navigate]);
}
