// What the menu at the title holds; it loads with the first use of the menu.
import { useRouter } from '@tanstack/react-router';
import { BookmarkPlus, House, Pencil, Save, Trash2, Undo2 } from 'lucide-react';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { queryOf, sameList, type SavedView } from '@/lib/saved-views';
import { useConnectionState } from '@/lib/use-items';
import { focusList, remove, toggleHome } from './manage';
import { currentViews, say, useOpenView } from './store';
import type { Naming } from './view-title-menu';
import { OFF, refusal, writeViews, type Change } from './write';

const replaced =
  (id: string, query: string): Change =>
  (set) => ({ views: set.views.map((v) => (v.id === id ? { ...v, query } : v)), home: set.home });

/** "Save": writes the list into the open view at once and offers Undo. */
async function save(old: SavedView, query: string, onProblem: (problem: string | null) => void): Promise<void> {
  onProblem(null);
  try {
    await writeViews(replaced(old.id, query));
    say(`Saved “${old.name}”.`, () => void restore(old, query));
    focusList();
  } catch (error) {
    // The conflict has reloaded the views: the one saved into may be gone, and saving once more cannot reach it.
    if (currentViews().some((v) => v.id === old.id)) onProblem(refusal(error));
    else say(`“${old.name}” was deleted elsewhere. The list keeps its filters.`);
  }
}

/** Undo of "Save": the old definition comes back, the list stays. A view changed since that Save keeps the newer definition. */
async function restore(old: SavedView, written: string): Promise<void> {
  try {
    const now = currentViews().find((v) => v.id === old.id);
    if (!now) throw new Error('the view is gone.');
    if (now.query !== written) throw new Error('the view was changed elsewhere.');
    await writeViews(replaced(old.id, old.query));
    say(`Restored “${old.name}”.`);
    focusList();
  } catch (error) {
    say(`Could not restore “${old.name}”: ${(error as Error).message}`);
  }
}

export interface ViewTitleMenuItemsProps {
  /** "Save as new view…" or "Rename…": the name box takes the place of the title. */
  onName: (naming: Naming) => void;
  /** What the line must say under the title (a refused save); `null` takes it away. */
  onProblem: (problem: string | null) => void;
  /** An entry that puts the focus somewhere itself (the name box, the list): its move, run once the menu has closed (`useEntryFocus`). */
  onFocusEntry: (move: () => boolean) => void;
}

/** Saving the list, then what manages the open view. "Items" is no saved thing: it only has "Save as new view…". */
export function ViewTitleMenuItems({ onName, onProblem, onFocusEntry }: ViewTitleMenuItemsProps) {
  const router = useRouter();
  const { views, home, search, view, open, changed } = useOpenView();
  const off = OFF[useConnectionState()] ?? undefined;
  const query = queryOf(search);
  const nothing = !view && sameList(query, '') ? 'Filter, sort or switch the view first.' : undefined;
  const name = (naming: Naming) => {
    // The box takes the focus as it appears.
    onFocusEntry(() => true);
    onName(naming);
  };
  return (
    <>
      {view && changed && (
        <DropdownMenuItem glyph={Save} disabled={off} onClick={() => void save(view, query, onProblem)}>
          Save
        </DropdownMenuItem>
      )}
      <DropdownMenuItem glyph={BookmarkPlus} disabled={off ?? nothing} onClick={() => name('new')}>
        Save as new view…
      </DropdownMenuItem>
      {view && changed && (
        <DropdownMenuItem
          glyph={Undo2}
          onClick={() => {
            onFocusEntry(() => {
              focusList();
              return true;
            });
            onProblem(null);
            open(view);
          }}
        >
          Discard changes
        </DropdownMenuItem>
      )}
      {view && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem glyph={Pencil} disabled={off} onClick={() => name({ view, at: views!.indexOf(view) })}>
            Rename…
          </DropdownMenuItem>
          <DropdownMenuItem glyph={House} disabled={off} onClick={() => {
            onProblem(null);
            void toggleHome(view.id);
          }}>
            {home === view.id ? 'Remove as home page' : 'Set as home page'}
          </DropdownMenuItem>
          {/* The focus stays with the title, where the menu gives it back: not to an entry of the sidebar. */}
          <DropdownMenuItem glyph={Trash2} appearance="danger" disabled={off} onClick={() => {
            onProblem(null);
            void remove(router, view.id, () => {});
          }}>
            Delete
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}
