import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { ItemPicker } from '@/components/item-picker/item-picker';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import { Alert } from '@/components/ui/alert';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { ValueMenu } from '@/components/ui/value-menu';
import { WaveLine } from '@/components/waves/wave-line';
import { WaveList } from '@/components/waves/wave-list';
import type { WaveCanvasHandle } from '@/components/waves/wave-canvas';
import { fetchItemIds, type FetchIds } from '@/lib/item-ids';
import { lazyPart } from '@/lib/lazy-part';
import { scopableIds } from '@/lib/scope';
import { useSnapshot } from '@/lib/use-items';
import type { WavesData, WavesProblem } from '@/lib/use-waves';
import { loopEdges, summary } from '@/lib/waves';

// The board and React Flow load with the first board that is shown, never on a phone.
const WaveCanvas = lazyPart(() => import('@/components/waves/wave-canvas').then((m) => m.WaveCanvas));

/** A read that takes longer says so; a faster one only shows its board. */
const SLOW_MS = 1000;

export interface ItemWavesProps {
  /** The item whose children the board shows; `null`: none is chosen yet. */
  root: string | null;
  /** The last answer of the server for it; none while the first read runs or after it failed. */
  data?: WavesData;
  /** Why the last read gave nothing. */
  problem?: WavesProblem;
  /** Reads again. */
  onRetry: () => void;
  /** The window has no room for the board (below 48rem): the waves as a list. */
  phone: boolean;
  /** The IDs a search or filter matches; `null`: no filter. */
  matched: ReadonlySet<string> | null;
  /** What the list says when the filter leaves no card. */
  nothing: ReactNode;
  /** The item open in the drawer. */
  openId: string | null;
  /** The root the board had before this one: after "up one level" its card is the current one. */
  from: string | null;
  /** Critical path is on. */
  critical: boolean;
  /** Redundant dependencies are drawn. */
  redundant: boolean;
  /** Switches Critical path (`c`). */
  onTogglePath: () => void;
  /** Shows the waves of another item: the trail, the root menu, the picker and the keys. */
  onRoot: (id: string) => void;
  /** Opens a card in the drawer. */
  onOpen: (id: string) => void;
  /** Escape on the board: `true` when there was something to leave. */
  onEscape: () => boolean;
  /** "New child" of a root without children. */
  onNewChild: (parent: string) => void;
  /** Why "New child" is off. */
  newChildOff?: string;
}

/** The Waves view of one item in every state: the line above the board, then the board (a list on a phone) or what stands in its place. */
export function ItemWaves({ root, data, problem, onRetry, phone, matched, nothing, openId, from, critical, redundant, onTogglePath, onRoot, onOpen, onEscape, onNewChild, newChildOff }: ItemWavesProps) {
  const { rows } = useSnapshot();
  const [slow, setSlow] = useState(false);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  const room = useRoomBelow(area);
  const canvas = useRef<WaveCanvasHandle>(null);
  const loading = root !== null && !data && !problem;
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [loading, root]);

  const parents = scopableIds(rows.values());
  // The picker offers only items with children: the server selects by text, the store knows who has children.
  const fetchParents: FetchIds = async (filter, signal) => (await fetchItemIds(filter, signal)).filter((id) => parents.has(id));
  const picker = <ItemPicker filter={{}} label="Item" fetchIds={fetchParents} onPick={onRoot} />;
  if (root === null) return <EmptyState data-testid="waves-choose" title="Choose an item" message="Waves shows the children of one item." actions={picker} />;
  if (problem === 'unknown') return <EmptyState data-testid="waves-unknown" title="This item does not exist." message={root} actions={picker} />;

  const item = data?.root ?? rows.get(root);
  const title = item?.title ?? root;
  const trail = [];
  // The bound holds against a parent cycle in the files.
  for (let above = item?.parentId ? rows.get(item.parentId) : undefined; above && trail.length < 20; above = above.parentId ? rows.get(above.parentId) : undefined) {
    const { id, title: label } = above;
    trail.unshift({ id, label, onSelect: () => onRoot(id) });
  }
  const siblings = item
    ? [...rows.values()].filter((row) => row.parentId === item.parentId && (parents.has(row.id) || row.id === root)).sort((a, b) => a.title.localeCompare(b.title))
    : [];
  const board = data?.board;
  const empty = board?.nodes.length === 0;
  const cards = board && matched ? board.nodes.filter((node) => matched.has(node.item.id)).length : null;

  const drawn = board && !empty && !phone;

  return (
    <Stack gap={2}>
      <WaveLine
        trail={trail.length > 0 && <Breadcrumb label="Above this item" items={trail} nowrap />}
        root={
          siblings.length > 1 ? (
            <ValueMenu field="Waves of" value={root} choices={siblings.map((row) => ({ value: row.id, label: row.title }))} onPick={onRoot}>
              <Text variant="title" truncate>
                {title}
              </Text>
            </ValueMenu>
          ) : (
            <Text variant="title" truncate title={title}>
              {title}
            </Text>
          )
        }
        note={board && !empty ? summary(board) : undefined}
        zoom={
          drawn && (
            <>
              <Button icon={ZoomOut} label="Zoom out" onClick={() => canvas.current?.zoomOut()} />
              <Button icon={ZoomIn} label="Zoom in" onClick={() => canvas.current?.zoomIn()} />
            </>
          )
        }
        fit={drawn && <Button icon={Maximize} label="Fit" aria-keyshortcuts="f" onClick={() => canvas.current?.fit()} />}
      />
      {loading && slow && (
        <Text variant="body" role="status">
          Loading waves
        </Text>
      )}
      {problem === 'unreachable' && !board && (
        <Alert appearance="banner" data-testid="waves-failed" actions={<Button appearance="outline" onClick={onRetry}>Try again</Button>}>
          The waves could not be loaded.
        </Alert>
      )}
      {problem === 'unreachable' && board && (
        <Alert appearance="banner" tone="warning" data-testid="waves-stale" actions={<Button appearance="outline" onClick={onRetry}>Try again</Button>}>
          The waves may be out of date.
        </Alert>
      )}
      {board && loopEdges(board).size > 0 && (
        <Alert appearance="banner" tone="warning" data-testid="waves-loop">
          Some items block each other in a loop.
        </Alert>
      )}
      {empty ? (
        <EmptyState
          data-testid="waves-empty"
          title="No children to show"
          message={`“${title}” has no children, or all are scrapped.`}
          actions={
            <Button appearance="outline" disabled={!!newChildOff} title={newChildOff} onClick={() => onNewChild(root)}>
              New child
            </Button>
          }
        />
      ) : (
        board &&
        phone &&
        (cards === 0 ? nothing : <WaveList board={board} matched={matched} critical={critical} onOpen={onOpen} />)
      )}
      {drawn && (
        // The canvas fills the rest of the window, so the page does not scroll.
        <Stack ref={setArea}>
          {room && (
            <Suspense fallback={null}>
              <WaveCanvas
                key={root}
                ref={canvas}
                board={board}
                title={title}
                height={room}
                openId={openId}
                from={from}
                matched={matched}
                critical={critical}
                redundant={redundant}
                onOpen={onOpen}
                onInto={onRoot}
                onUp={() => item?.parentId && onRoot(item.parentId)}
                onTogglePath={onTogglePath}
                onEscape={onEscape}
              />
            </Suspense>
          )}
        </Stack>
      )}
    </Stack>
  );
}
