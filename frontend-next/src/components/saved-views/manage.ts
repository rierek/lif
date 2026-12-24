// Managing the views: rename, move, drag, home page, delete and their undo. It loads with the first use of a menu, a key or a mouse
// on an entry, so the first paint carries none of it.
import type { AnyRouter } from '@tanstack/react-router';
// With this part, so that "paused until the connection is back" can still show when the server is gone.
import '@/components/ui/toast';
import type { DragEvent } from 'react';
import { connection } from '@/lib/client';
import { nameProblem, newViewId } from '@/lib/saved-view-write';
import { placed, queryOf, type SavedView } from '@/lib/saved-views';
import { readPage, withPage } from '@/lib/view-url';
import { currentState, currentViews, publish, say } from './store';
import { OFF, refusal, writeViews } from './write';

export const find = (id: string) => currentViews().find((v) => v.id === id);

/** Puts the focus on the link or the dots of an entry, once it is drawn. */
export const focusEntry = (id: string, control: 'a' | 'button') =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-view="${CSS.escape(id)}"] ${control}`)?.focus());

/** What a refused move, home page or delete says. */
const notDone = (error: unknown, name: string, what: string) =>
  say((error as Error).name === 'ConflictError' ? `The views changed elsewhere and were loaded again. “${name}” was not ${what}.` : refusal(error));

/** The open view follows the address: `id` is put into it or taken out, the list stays. */
const openAs = (router: AnyRouter, id: string | null) =>
  void router.navigate({ to: '.', search: (prev: Parameters<typeof readPage>[0]) => withPage(prev, { ...readPage(prev), saved: id }), replace: true });

export function rename(id: string, fromMenu: boolean): void {
  publish({ renaming: { id, fromMenu } });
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
    say(was ? 'The web UI now opens with Items.' : `The web UI now opens with “${view.name}”.`);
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
  say(`Deleted “${view.name}”.${home ? ' The web UI now opens with Items.' : ''}`, () => void restore(router, view, at, home, left));
}

/** Undo of "Delete": name, place, saved list and home mark come back. */
async function restore(router: AnyRouter, view: SavedView, at: number, home: boolean, left: string | null): Promise<void> {
  try {
    if (nameProblem(view.name, currentViews())) throw new Error('another view has this name.');
    const id = find(view.id) ? newViewId(currentViews()) : view.id;
    await writeViews((set) => ({ views: placed(set.views, { ...view, id }, at), home: home ? id : set.home }), true);
    say(`Restored “${view.name}”.`);
    focusEntry(id, 'a');
    const search = router.state.location.search as Parameters<typeof readPage>[0];
    if (left !== null && readPage(search).saved === null && queryOf(search) === left) openAs(router, id);
  } catch (error) {
    say(`Could not restore “${view.name}”: ${(error as Error).message}`);
  }
}

/** `F2`, `Delete` and `Alt` with an arrow on an entry. */
export function onEntryKey(router: AnyRouter, id: string, key: string, onDeleted?: () => void): void {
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

/** Dragging an entry with a mouse. A drop outside an entry, or `Esc`, ends the drag without a change. */
export const dragProps = (id: string) => ({
  onDragStart(event: DragEvent) {
    if (OFF[connection.getState()]) return event.preventDefault();
    // Only our own type: a box of text takes nothing, and no window follows the link.
    event.dataTransfer.clearData();
    event.dataTransfer.setData(TYPE, id);
    event.dataTransfer.effectAllowed = 'move';
    publish({ drag: { id, over: null, after: false } });
  },
  onDragOver(event: DragEvent) {
    const { drag } = currentState();
    if (!drag) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > box.top + box.height / 2;
    if (drag.over !== id || drag.after !== after) publish({ drag: { ...drag, over: id, after } });
  },
  onDrop(event: DragEvent) {
    const { drag } = currentState();
    if (!drag) return;
    event.preventDefault();
    publish({ drag: null });
    if (drag.id === id) return;
    const rest = currentViews().filter((v) => v.id !== drag.id);
    void move(drag.id, rest.findIndex((v) => v.id === id) + (drag.after ? 1 : 0));
  },
  onDragEnd: () => publish({ drag: null })
});

/** The pointer left the list with a dragged entry: no place is marked. */
export function onDragLeave(event: DragEvent): void {
  const { drag } = currentState();
  if (drag?.over && !event.currentTarget.contains(event.relatedTarget as Node | null)) publish({ drag: { ...drag, over: null } });
}
