// Managing the views: rename, move, drag, home page, delete and their undo. It loads with the first use of a menu, a key or a mouse
// on an entry, so the first paint carries none of it.
import type { AnyRouter } from '@tanstack/react-router';
// With this part, so that "paused until the connection is back" can still show when the server is gone.
import '@/components/ui/toast';
import { connection } from '@/lib/client';
import { focusLost } from '@/lib/focus-back';
import { nameProblem, newViewId } from '@/lib/saved-view-write';
import { placed, queryOf, type SavedView } from '@/lib/saved-views';
import { focusList as focusShown } from '@/lib/use-return-focus';
import { readPage, withPage } from '@/lib/view-url';
import { currentState, currentViews, publish, say } from './store';
import { OFF, refusal, writeViews } from './write';

export const find = (id: string) => currentViews().find((v) => v.id === id);

/** Puts the focus on the link or the dots of an entry, once it is drawn. */
export const focusEntry = (id: string, control: 'a' | 'button') =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-view="${CSS.escape(id)}"] ${control}`)?.focus());

/** Puts the focus on the title button, once it is drawn. */
export const focusTitle = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('main [data-opener]')?.focus());

/** After a save or Discard the focus is on the list again: the row or card with the cursor, else the search, else the title. */
export const focusList = () =>
  requestAnimationFrame(() => {
    // The Roadmap is a tree, which the shared helper does not know; it knows the table, the Board and the Waves.
    const row = document.querySelector<HTMLElement>('main [role=treegrid] [tabindex="0"]');
    if (row) row.focus();
    else if (!focusShown(null)) document.querySelector<HTMLElement>('main [data-opener]')?.focus();
  });

/** Gives `view` a new name; `at` is its place when the box opened. Resolves to why the name is refused, or to nothing once it is saved. */
export async function renameView(view: SavedView, name: string, at?: number): Promise<string | undefined> {
  // The same name writes nothing.
  if (name === view.name) return;
  const refused = nameProblem(
    name,
    currentViews().filter((v) => v.id !== view.id)
  );
  if (refused) return refused;
  try {
    // Into its view; one deleted elsewhere comes back under the new name, which is what "Save once more" promises.
    await writeViews((set) => {
      const now = set.views.findIndex((v) => v.id === view.id);
      return { views: placed(set.views, { ...(set.views[now] ?? view), name }, now < 0 ? (at ?? set.views.length) : now), home: set.home };
    });
  } catch (error) {
    return refusal(error);
  }
}

/** What a refused move, home page or delete says. */
const notDone = (error: unknown, name: string, what: string) =>
  say((error as Error).name === 'ConflictError' ? `The views changed elsewhere and were loaded again. “${name}” was not ${what}.` : refusal(error));

/** The open view follows the address: `id` is put into it or taken out, the list stays. */
const openAs = (router: AnyRouter, id: string | null) =>
  void router.navigate({ to: '.', search: (prev: Parameters<typeof readPage>[0]) => withPage(prev, { ...readPage(prev), saved: id }), replace: true });

export function rename(id: string, fromMenu: boolean): void {
  const view = find(id);
  // The view as it is now: the box stays, and can still save it, when it is deleted elsewhere meanwhile.
  if (view) publish({ renaming: { view, at: currentViews().indexOf(view), fromMenu } });
}

/** Moves the entry to the place `to` at once; a refusal takes it back. */
export async function move(id: string, to: number): Promise<void> {
  const views = currentViews();
  const view = find(id);
  if (!view || to < 0 || to >= views.length || views.indexOf(view) === to) return;
  publish({ moved: `“${view.name}” is now ${to + 1} of ${views.length}.` });
  try {
    await writeViews((set) => ({ views: placed(set.views, set.views.find((v) => v.id === id) ?? view, to), home: set.home }), true);
  } catch (error) {
    publish({ moved: '' });
    notDone(error, view.name, 'moved');
  }
}

export async function toggleHome(id: string): Promise<void> {
  const view = find(id);
  if (!view) return;
  const was = currentState().home === id;
  try {
    await writeViews((set) => ({ views: set.views, home: was ? null : id }));
    say(was ? 'The web UI now opens with Start.' : `The web UI now opens with “${view.name}”.`);
  } catch (error) {
    notDone(error, view.name, was ? 'removed as home page' : 'set as home page');
  }
}

/** Deletes at once and offers Undo. `onDeleted` closes what the message could not be reached from (the phone sheet). */
export async function remove(router: AnyRouter, id: string, onDeleted?: () => void): Promise<void> {
  const views = currentViews();
  const view = find(id);
  if (!view) return;
  const at = views.indexOf(view);
  const home = currentState().home === id;
  const search = router.state.location.search as Parameters<typeof readPage>[0];
  // The list of the open view stays; it is remembered, so Undo can tell whether it was left since.
  const left = readPage(search).saved === id ? queryOf(search) : null;
  onDeleted?.();
  if (left !== null) openAs(router, null);
  // The sheet of a phone gives the focus back to its button by itself.
  if (!onDeleted) {
    const next = views[at + 1] ?? views[at - 1];
    if (next) focusEntry(next.id, 'a');
    else requestAnimationFrame(() => document.querySelector<HTMLElement>('nav[aria-label="Main"] a')?.focus());
  }
  try {
    await writeViews((set) => ({ views: set.views.filter((v) => v.id !== id), home: set.home === id ? null : set.home }), true);
  } catch (error) {
    if (left !== null) openAs(router, id);
    return notDone(error, view.name, 'deleted');
  }
  say(`Deleted “${view.name}”.${home ? ' The web UI now opens with Start.' : ''}`, () => void restore(router, view, at, home, left));
}

/** Undo of "Delete": name, place, saved list and home mark come back. */
async function restore(router: AnyRouter, view: SavedView, at: number, home: boolean, left: string | null): Promise<void> {
  try {
    if (nameProblem(view.name, currentViews())) throw new Error('another view has this name.');
    const id = find(view.id) ? newViewId(currentViews()) : view.id;
    await writeViews((set) => ({ views: placed(set.views, { ...view, id }, at), home: home ? id : set.home }), true);
    say(`Restored “${view.name}”.`);
    // To the entry, or where none is drawn (a phone, a closed sidebar) to the title, and only where the press on Undo lost the
    // focus; with `u` it stays where the person is.
    requestAnimationFrame(() => {
      if (focusLost()) (document.querySelector<HTMLElement>(`[data-view="${CSS.escape(id)}"] a`) ?? document.querySelector<HTMLElement>('main [data-opener]'))?.focus();
    });
    const search = router.state.location.search as Parameters<typeof readPage>[0];
    if (left !== null && readPage(search).saved === null && queryOf(search) === left) openAs(router, id);
  } catch (error) {
    say(`Could not restore “${view.name}”: ${(error as Error).message}`);
  }
}

/** The entry an event of the list comes from; a menu is drawn outside it. */
const entryOf = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>('li[data-view]') ?? null;

/** `F2`, `Delete` and `Alt` with an arrow on an entry. */
export function onEntryKey(router: AnyRouter, event: KeyboardEvent, onDeleted?: () => void): void {
  const { key } = event;
  const id = entryOf(event.target)?.dataset.view;
  const arrow = event.altKey && (key === 'ArrowUp' || key === 'ArrowDown');
  // In the name box these keys are text.
  if (!id || !(arrow || key === 'F2' || key === 'Delete') || (event.target as Element).tagName === 'INPUT') return;
  const off = OFF[connection.getState()];
  if (off) return say(off);
  if (key === 'F2') return rename(id, false);
  if (key === 'Delete') return void remove(router, id, onDeleted);
  const at = currentViews().findIndex((v) => v.id === id);
  // The entry moves in the page, which takes the focus off it: the same control gets it back.
  const control = document.activeElement?.tagName === 'BUTTON' ? 'button' : 'a';
  void move(id, key === 'ArrowUp' ? at - 1 : at + 1);
  focusEntry(id, control);
}

const TYPE = 'application/x-lif-view';
/** The look of the dragged entry, and the line where it will land: above or below the entry under the pointer. */
const DRAGGED = 'opacity-50';
const LINE = ['after:absolute', 'after:inset-x-2', 'after:h-0.5', 'after:bg-brand'];
const BEFORE = 'after:-top-0.5';
const AFTER = 'after:-bottom-0.5';
const watched = new WeakSet<HTMLElement>();

/**
 * Dragging the entries of `list` with a mouse: a dim dragged entry and a line where it will land. A drop outside an entry, or `Esc`,
 * ends the drag without a change.
 */
export function watchDrag(list: HTMLElement): void {
  if (watched.has(list)) return;
  watched.add(list);
  let dragged: HTMLElement | null = null;
  let marked: HTMLElement | null = null;
  const unmark = () => {
    marked?.classList.remove(...LINE, BEFORE, AFTER);
    marked = null;
  };
  const end = () => {
    unmark();
    dragged?.classList.remove(DRAGGED);
    dragged = null;
  };
  const below = (event: DragEvent, entry: HTMLElement) => {
    const box = entry.getBoundingClientRect();
    return event.clientY > box.top + box.height / 2;
  };
  list.addEventListener('dragstart', (event) => {
    const entry = entryOf(event.target);
    if (!entry || OFF[connection.getState()]) return event.preventDefault();
    // Only our own type: a box of text takes nothing, and no window follows the link.
    event.dataTransfer!.clearData();
    event.dataTransfer!.setData(TYPE, entry.dataset.view!);
    event.dataTransfer!.effectAllowed = 'move';
    dragged = entry;
    entry.classList.add(DRAGGED);
  });
  list.addEventListener('dragover', (event) => {
    const entry = entryOf(event.target);
    if (!dragged || !entry) return;
    event.preventDefault();
    unmark();
    marked = entry;
    entry.classList.add(...LINE, below(event, entry) ? AFTER : BEFORE);
  });
  list.addEventListener('dragleave', (event) => {
    if (!list.contains(event.relatedTarget as Node | null)) unmark();
  });
  list.addEventListener('drop', (event) => {
    const entry = entryOf(event.target);
    const id = dragged?.dataset.view;
    if (!id || !entry) return;
    event.preventDefault();
    const over = entry.dataset.view;
    const after = below(event, entry);
    end();
    if (over === id) return;
    const rest = currentViews().filter((v) => v.id !== id);
    void move(id, rest.findIndex((v) => v.id === over) + (after ? 1 : 0));
  });
  list.addEventListener('dragend', end);
}
