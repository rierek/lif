import { CirclePlay, Flag, ListTodo } from 'lucide-react';
import { Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { lazyPart } from '@/lib/lazy-part';
import { openSearch, viewKind, type SavedView } from '@/lib/saved-views';
import { useWorkflow } from '@/lib/workflow';
import { SavedViewRow } from './saved-view-row';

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
}

/** The entries of the saved views, or what stands in their place: nothing while they load, the way to make one, or why they cannot be read. */
export function SavedViewList({ views, home, currentId, error, onRetry, withItems = false, onOpen }: SavedViewListProps) {
  const workflow = useWorkflow();
  const look = (view: SavedView) => {
    const kind = viewKind(view.query);
    if (typeof kind === 'string') return { glyph: GLYPHS[kind] };
    const status = workflow.status(kind.status);
    return { glyph: status.glyph, tone: status.color };
  };
  return (
    // Not the List atom: its grid lets a long name widen the column instead of ending it in an ellipsis.
    <ul className="flex flex-col gap-1">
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
        views?.map((view) => (
          <li key={view.id}>
            <SavedViewRow search={openSearch(view)} name={view.name} {...look(view)} home={view.id === home} current={view.id === currentId} onOpen={onOpen} />
          </li>
        ))
      )}
    </ul>
  );
}
