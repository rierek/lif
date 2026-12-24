import { useRouter } from '@tanstack/react-router';
import { CirclePlay, Flag, ListTodo } from 'lucide-react';
import { Suspense, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { lazyPart } from '@/lib/lazy-part';
import { openSearch, viewKind, type SavedView } from '@/lib/saved-views';
import { cn } from '@/lib/utils';
import { useWorkflow } from '@/lib/workflow';
import { SavedViewMenu } from './saved-view-menu';
import { SavedViewRow } from './saved-view-row';
import { useViews } from './store';

type Manage = typeof import('./manage');
const loadManage = () => import('./manage');
const SavedViewRename = lazyPart(() => import('./saved-view-rename').then((m) => m.SavedViewRename));
const Alert = lazyPart(() => import('@/components/ui/alert').then((m) => m.Alert));

const GLYPHS = { ready: CirclePlay, roadmap: Flag, list: ListTodo };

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

/** The entries of the saved views, or what stands in their place: nothing while they load, the way to make one, or why they cannot be read. */
export function SavedViewList({ views, home, currentId, error, onRetry, withItems = false, onOpen, manage = false, onDeleted }: SavedViewListProps) {
  const workflow = useWorkflow();
  const router = useRouter();
  const { renaming, drag, moved } = useViews();
  // The managing part loads with the first key or mouse on an entry; a menu brings it too.
  const [managing, setManaging] = useState<Manage>();
  const fetchManaging = () => void (managing ?? loadManage().then(setManaging, () => {}));
  const entry = (view: SavedView) => ({
    'data-view': view.id,
    ...managing?.dragProps(view.id),
    onPointerEnter: (event: PointerEvent) => event.pointerType === 'mouse' && fetchManaging(),
    onKeyDown: (event: KeyboardEvent) => {
      const arrow = event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown');
      // A menu is drawn outside the entry: its keys are its own. In the name box they are text.
      if (!(arrow || event.key === 'F2' || event.key === 'Delete') || renaming?.id === view.id || !event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      void loadManage().then((m) => m.onEntryKey(router, view.id, event.key, onDeleted));
    }
  });
  const look = (view: SavedView) => {
    const kind = viewKind(view.query);
    if (typeof kind === 'string') return { glyph: GLYPHS[kind] };
    const status = workflow.status(kind.status);
    return { glyph: status.glyph, tone: status.color };
  };
  const list = (
    // Not the List atom: its grid lets a long name widen the column instead of ending it in an ellipsis.
    <ul className="flex flex-col gap-1" onDragLeave={managing?.onDragLeave}>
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
      ) : views?.length === 0 ? (
        <li className="px-3.5">
          <Text variant="meta">No views yet. Filter the list and choose “Save view”.</Text>
        </li>
      ) : (
        views?.map((view) => {
          const row = <SavedViewRow search={openSearch(view)} name={view.name} {...look(view)} home={view.id === home} current={view.id === currentId} onOpen={onOpen} managed={manage} />;
          if (!manage) return <li key={view.id}>{row}</li>;
          return (
            <li
              key={view.id}
              {...entry(view)}
              // The line says where a dragged entry lands.
              className={cn(
                'group relative',
                drag?.id === view.id && 'opacity-50',
                drag?.over === view.id && 'after:absolute after:inset-x-2 after:h-0.5 after:bg-brand',
                drag?.over === view.id && (drag.after ? 'after:-bottom-0.5' : 'after:-top-0.5')
              )}
            >
              {renaming?.id === view.id ? (
                <Suspense fallback={null}>
                  <SavedViewRename id={view.id} stacked={withItems} />
                </Suspense>
              ) : (
                <>
                  {row}
                  <span className="absolute inset-y-0 right-1 flex items-center pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:has-data-popup-open:opacity-100">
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
  if (!manage) return list;
  return (
    <>
      {list}
      <Announce>{moved}</Announce>
    </>
  );
}
