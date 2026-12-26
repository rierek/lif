import { useRouter } from '@tanstack/react-router';
import { CirclePlay, Flag, ListTodo, SquareKanban, Waves } from 'lucide-react';
import { Suspense, type KeyboardEvent, type PointerEvent } from 'react';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { reportLoaded, reportLoadFailed } from '@/components/ui/load-failed';
import { Text } from '@/components/ui/text';
import { lazyPart } from '@/lib/lazy-part';
import { openSearch, placed, viewKind, type SavedView } from '@/lib/saved-views';
import { useWorkflow } from '@/lib/workflow';
import { useViewCounts } from './counts';
import { SavedViewMenu } from './saved-view-menu';
import { SavedViewRow } from './saved-view-row';
import { useViews } from './store';

const loadManage = () => import('./manage');
const SavedViewRename = lazyPart(() => import('./saved-view-rename').then((m) => m.SavedViewRename));
const Alert = lazyPart(() => import('@/components/ui/alert').then((m) => m.Alert));

const GLYPHS = { ready: CirclePlay, roadmap: Flag, board: SquareKanban, waves: Waves, list: ListTodo };

export interface SavedViewListProps {
  /** The views in their saved order; `null` while they load and while they cannot be read. */
  views: readonly SavedView[] | null;
  /** The ID of the home view. */
  home: string | null;
  /** The ID of the open view; `null` without one. */
  currentId: string | null;
  /** Why the views cannot be read. */
  error: string | null;
  /** "Try again" after an error. */
  onRetry: () => void;
  /** The entry "Items" stands first: a list that replaces the navigation (the phone sheet). */
  withItems?: boolean;
  /** Called when an entry opens. */
  onOpen?: () => void;
  /** The entries can be renamed, moved and deleted: the sidebar and the phone sheet, not the list of the closed sidebar. */
  manage?: boolean;
  /** Called when "Delete" runs on an entry: what the message with Undo could not be reached from closes. */
  onDeleted?: () => void;
}

/** The glyph of a view, by what it shows: the Ready list, one status, the Roadmap, the Board, Waves, else a list. */
export function useViewLook() {
  const workflow = useWorkflow();
  return (view: SavedView) => {
    const kind = viewKind(view.query, workflow.statuses);
    if (typeof kind === 'string') return { glyph: GLYPHS[kind] };
    const status = workflow.status(kind.status);
    return { glyph: status.glyph, tone: status.color };
  };
}

/** The entries of the saved views, or what stands in their place: nothing while they load, the way to make one, or why they cannot be read. */
export function SavedViewList({ views, home, currentId, error, onRetry, withItems = false, onOpen, manage = false, onDeleted }: SavedViewListProps) {
  const look = useViewLook();
  const router = useRouter();
  const { renaming, moved } = useViews();
  // A view renamed here and deleted elsewhere keeps its box, with the name typed into it.
  const shown = renaming && views && !views.some((v) => v.id === renaming.view.id) ? placed(views, renaming.view, renaming.at) : views;
  const counts = useViewCounts(shown);
  // The keys and the drag of the entries are wholly in the managing part: the list only hands over, so it loads with the first use.
  const handOver = manage && {
    onKeyDown: (event: KeyboardEvent) => {
      const native = event.nativeEvent;
      // The keys of an entry; in the name box they are text. The browser does nothing beside them, also before the part is there.
      const ours = event.key === 'F2' || event.key === 'Delete' || (event.altKey && /Up|Down/.test(event.key));
      if (!ours || (event.target as Element).tagName === 'INPUT') return;
      event.preventDefault();
      void loadManage().then((m) => {
        reportLoaded();
        m.onEntryKey(router, native, onDeleted);
      }, reportLoadFailed);
    },
    onPointerEnter: (event: PointerEvent<HTMLElement>) => {
      const list = event.currentTarget;
      if (event.pointerType === 'mouse') void loadManage().then((m) => m.watchDrag(list));
    }
  };
  const list = (
    // Not the List atom: its grid lets a long name widen the column instead of ending it in an ellipsis.
    <ul className="flex flex-col gap-1" {...handOver}>
      {withItems && (
        <li>
          <SavedViewRow search={null} name="Items" glyph={ListTodo} current={currentId === null} onOpen={onOpen} />
        </li>
      )}
      {error !== null ? (
        <li className="flex flex-col items-start gap-2 px-3.5">
          <Suspense fallback={null}>
            <Alert>The views could not be loaded: {error}</Alert>
          </Suspense>
          <Button appearance="outline" size="small" onClick={onRetry}>
            Try again
          </Button>
        </li>
      ) : shown?.length === 0 ? (
        <li className="px-3.5">
          <Text variant="meta">No views yet. Filter the list and choose “Save as new view…”.</Text>
        </li>
      ) : (
        shown?.map((view, i) => {
          const row = <SavedViewRow search={openSearch(view)} name={view.name} {...look(view)} home={view.id === home} current={view.id === currentId} onOpen={onOpen} managed={manage} count={counts[i]} />;
          if (!manage) return <li key={view.id}>{row}</li>;
          return (
            <li key={view.id} data-view={view.id} className="group relative">
              {renaming?.view.id === view.id ? (
                <Suspense fallback={row}>
                  <SavedViewRename id={view.id} stacked={withItems} />
                </Suspense>
              ) : (
                <>
                  {row}
                  <span className="absolute inset-y-0 right-3 pointer-coarse:right-1 flex items-center pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:has-data-popup-open:opacity-100">
                    <SavedViewMenu id={view.id} name={view.name} onDeleted={onDeleted} />
                  </span>
                </>
              )}
            </li>
          );
        })
      )}
    </ul>
  );
  // The new place of a moved entry; empty where nothing is managed.
  return (
    <>
      {list}
      <Announce>{moved}</Announce>
    </>
  );
}
