// The saved views of the project as the UI holds them: one set for the sidebar, the title line and the phone sheet. It loads with the
// first part that shows views, again when the window gets the focus back or the connection returns (views.yml has no change signal).
// The writes load with the first change (`write.ts`). It also holds what the parts that show views share: the message, the entry being
// renamed or dragged.
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { ViewsDocument } from '@/graphql/views/generated';
import { client, connection } from '@/lib/client';
import { openSearch, queryOf, sameList, type SavedView } from '@/lib/saved-views';
import { readPage, type ViewSearch } from '@/lib/view-url';

/** The views as one whole: what is read and written. */
export interface ViewsSet {
  views: readonly SavedView[];
  home: string | null;
  version: string;
}

/** What happened, in one sentence, and the way back when there is one. */
export interface Message {
  text: string;
  undo?: () => void;
}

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
  /** What an action of the person did. */
  message: Message | null;
  /** What happened elsewhere; it waits for a message with Undo to end. */
  notice: Message | null;
  /** The new place of a moved view, said but not shown. */
  moved: string;
  /** The entry that is a name box, and whether its menu asked for it. */
  renaming: { id: string; fromMenu: boolean } | null;
  /** The dragged entry and where it would land: before or after the entry `over`. */
  drag: { id: string; over: string | null; after: boolean } | null;
}

let state: ViewsState = { views: null, home: null, version: '', error: null, elsewhere: 0, fresh: false, message: null, notice: null, moved: '', renaming: null, drag: null };
/** Writes started and answered: a load that overlaps one may hold the older set and is dropped. */
let writes = 0;
const listeners = new Set<() => void>();
let stop = () => {};

export function publish(next: Partial<ViewsState>): void {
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

/** What `/` opens: the address of the home view, else of the plain list (none set, gone since, or the views cannot be read). */
export async function homeSearch(): Promise<ViewSearch> {
  await loadViews(true);
  const view = state.views?.find((v) => v.id === state.home);
  return view ? { view: openSearch(view) } : {};
}

/** The views as they are now, for an action that runs later than the render that offered it (Undo). */
export const currentViews = () => state.views ?? [];
export const currentState = () => state;
export const currentSet = (): ViewsSet | null => (state.views === null ? null : { views: state.views, home: state.home, version: state.version });
export const publishSet = (set: ViewsSet) => publish({ views: set.views, home: set.home, version: set.version, error: null });
/** A load under way answers with a set that may be older than the write: it is dropped. */
export const holdLoads = () => void writes++;

/** Says what an action did, with Undo when there is one; it takes the place of the message before. `null` takes it away. */
export const say = (text: string | null, undo?: () => void) => publish({ message: text === null ? null : { text, undo } });
/** Says what happened elsewhere, without an action of the person. */
export const tell = (text: string | null) => publish({ notice: text === null ? null : { text } });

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
