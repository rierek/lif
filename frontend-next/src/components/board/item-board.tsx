import { Plus } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import type { BoardGridProps } from '@/components/board/board-grid';
import { BoardList } from '@/components/board/board-list';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { lazyPart } from '@/lib/lazy-part';
import type { MoveBanner } from '@/lib/use-card-move';

// The grid is its own chunk: a phone never draws it.
const BoardGrid = lazyPart(() => import('@/components/board/board-grid').then((m) => m.BoardGrid));

const AND = new Intl.ListFormat('en', { type: 'conjunction' });

export interface ItemBoardProps extends BoardGridProps {
  /** The window is below 48rem: one status at a time, no grid. */
  phone: boolean;
  /** The workflow or the store is not there yet. */
  loading: boolean;
  /** How many items the store holds, of any type. */
  items: number;
  /** How many of them are cards, in shown and hidden columns, without search and filters. */
  total: number;
  /** How many cards the search and filters leave. */
  found: number;
  /** How many of those stand in hidden columns or lanes. */
  hidden: number;
  /** "Show all": shows the hidden columns and lanes again. */
  onShowHidden: () => void;
  /** The names of the types that are no cards (those with emphasis in the workflow). */
  containerTypes: readonly string[];
  /** What stands in place of the grid when the search or filters leave no card. */
  nothing: ReactNode;
  /** "New item"; none while nothing can be written. */
  onNewItem?: () => void;
  /** "Show containers" of a board that holds containers only. */
  onShowContainers: () => void;
  /** Why the last move of a card did not go through, above the board. */
  banner?: MoveBanner | null;
}

/** The Board view of the items in each of its states: the cards as a grid or on a phone by status, or what stands in their place and the way on. */
export function ItemBoard({ phone, loading, items, total, found, hidden, containerTypes, nothing, onNewItem, onShowContainers, onShowHidden, banner, ...grid }: ItemBoardProps) {
  const { expanded: _expanded, locked: _locked, picked: _picked, onEscape: _onEscape, movable: _movable, onMove: _onMove, onSetStatus: _onSetStatus, ...list } = grid;
  const loadingText = (
    <Text variant="body" role="status">
      Loading
    </Text>
  );
  const newItem = onNewItem && (
    <Button appearance="primary" icon={Plus} onClick={onNewItem}>
      New item
    </Button>
  );
  const plural = AND.format(containerTypes.map((name) => `${name}s`));
  const body = loading ? (
    loadingText
  ) : items === 0 ? (
    <EmptyState data-testid="board-empty" message="No items yet" actions={newItem} />
  ) : total === 0 ? (
    <EmptyState
      data-testid="board-containers"
      title="No cards yet"
      message={`The board shows work items. ${plural.charAt(0).toUpperCase()}${plural.slice(1)} are lanes.`}
      actions={
        <>
          {newItem}
          <Button appearance="outline" onClick={onShowContainers}>
            Show containers
          </Button>
        </>
      }
    />
  ) : found === 0 ? (
    nothing
  ) : found === hidden ? (
    <EmptyState
      data-testid="board-hidden"
      title="No cards to show"
      message={`${hidden === 1 ? '1 card is' : `${hidden} cards are`} in hidden columns or lanes.`}
      actions={
        <Button appearance="outline" onClick={onShowHidden}>
          Show all
        </Button>
      }
    />
  ) : phone ? (
    <BoardList {...list} />
  ) : (
    <Suspense fallback={loadingText}>
      <BoardGrid {...grid} />
    </Suspense>
  );
  return (
    <>
      {banner && (
        <Alert
          appearance="banner"
          tone={banner.again ? 'warning' : 'danger'}
          data-testid="board-banner"
          actions={
            <>
              {banner.again && (
                <Button appearance="outline" onClick={banner.again}>
                  Apply again
                </Button>
              )}
              <Button appearance="ghost" onClick={banner.dismiss}>
                Dismiss
              </Button>
            </>
          }
        >
          {banner.message}
        </Alert>
      )}
      {body}
    </>
  );
}
