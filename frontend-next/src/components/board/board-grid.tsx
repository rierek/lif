import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { BoardCard } from '@/components/board/board-card';
import type { BoardListProps } from '@/components/board/board-list';
import { StatusLabel } from '@/components/item/status-label';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import { Button } from '@/components/ui/button';
import { GroupLabel } from '@/components/ui/group-label';
import { Text } from '@/components/ui/text';
import { drawnIndices, firstTarget, keptTarget, nextTarget, PITCH, shownRows, visibleRange, type NavLane } from '@/lib/board';
import { interaction, type InteractionId } from '@/lib/interactions';

export interface BoardGridProps extends BoardListProps {
  /** Escape on a card: `true` when there was something to leave. */
  onEscape: () => boolean;
}

const KEYS: readonly InteractionId[] = ['board.column', 'board.across', 'board.ends', 'board.open', 'board.escape'];
/** The least the board takes, so a low window does not scroll the page. */
const LEAST = 240;
// In rem: the column heads that stick to the top, and the room of a cell above its first card.
const HEAD = 2.25;
const PAD = 0.5;
const COLUMN = 15;
const GAP = 0.5;

const targetOf = (box: Element, key: string) => box.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(key)}"] [data-board-target]`);
const keyOf = (from: Element) => from.closest('[data-board-key]')?.getAttribute('data-board-key') ?? undefined;

/**
 * The columns of the Board in one box that scrolls both ways, the column heads at its top. Only the cards in view are in the DOM,
 * with the current and the open one; a cell keeps its full height. The board is one tab stop, the current card; the arrows, Home
 * and End move it, also to a card that was not drawn, and the focus stays on the item when the board changes.
 */
export function BoardGrid({ columns, lanes, parentOf, menu, openId, onOpen, onShowAll, onEscape }: BoardGridProps) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const room = useRoomBelow(box, LEAST);
  // The view of the box in rem: `step` counts the whole card pitches scrolled, so a scroll renders only when one has passed.
  const [view, setView] = useState(() => ({ step: 0, height: window.innerHeight / 16, width: 0 }));
  const rem = useRef(16);
  useLayoutEffect(() => {
    if (!box) return;
    rem.current = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const measure = () => {
      const height = box.clientHeight / rem.current;
      const width = box.clientWidth;
      setView((now) => (now.height === height && now.width === width ? now : { ...now, height, width }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    measure();
    return () => observer.disconnect();
  }, [box]);

  const cells = useMemo(() => lanes.map((lane) => lane.cells.map(shownRows)), [lanes]);
  const nav = useMemo<NavLane[]>(() => cells.map((lane) => ({ head: null, open: true, cells: lane.map((rows) => rows.map((row) => row.id)) })), [cells]);

  // The current card: the one with the focus, kept when it goes to another cell, else its neighbour.
  const [current, setCurrent] = useState<string | null>(null);
  const previous = useRef(nav);
  const stop = current === null ? firstTarget(nav) : keptTarget(previous.current, nav, current);
  useLayoutEffect(() => {
    previous.current = nav;
    if (current !== null && stop !== current) setCurrent(stop ?? null);
  }, [nav, current, stop]);

  // A card that moves to another cell is a new node. When the old one had the focus and nothing else took it, the new one gets it.
  const focused = useRef<Element | null>(null);
  const column = useRef(0);
  useLayoutEffect(() => {
    if (!box || !focused.current || focused.current.isConnected) return;
    focused.current = null;
    if (stop && (document.activeElement === null || document.activeElement === document.body)) targetOf(box, stop)?.focus();
  });
  const onFocus = (event: FocusEvent) => {
    const key = keyOf(event.target);
    // The menu of a card is drawn outside the box: its focus events arrive here too.
    if (!key || !event.currentTarget.contains(event.target)) return;
    focused.current = event.target;
    setCurrent(key);
    // The column last used: the way out of a lane head.
    column.current = nav.map((lane) => lane.cells.findIndex((cell) => cell.includes(key))).find((at) => at >= 0) ?? column.current;
  };
  const onBlur = ({ currentTarget, target }: FocusEvent) => {
    // A node that React takes out blurs too: only one that is still there was left.
    queueMicrotask(() => {
      if (focused.current === target && target.isConnected && !currentTarget.contains(document.activeElement)) focused.current = null;
    });
  };

  const go = (next: string) => {
    flushSync(() => setCurrent(next));
    const target = box && targetOf(box, next);
    target?.focus({ preventScroll: true });
    target?.closest('[data-board-key]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const from = event.target as Element;
    if (!from.hasAttribute('data-board-target') || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const id = KEYS.find((entry) => interaction(entry).keys!.includes(event.key));
    if (!id) return;
    if (id === 'board.open') {
      // The button opens by itself; a held key must not.
      if (event.repeat) event.preventDefault();
      return;
    }
    if (id === 'board.escape') {
      if (onEscape()) event.preventDefault();
      return;
    }
    event.preventDefault();
    const next = nextTarget(nav, keyOf(from)!, event.key, column.current);
    if (next) go(next);
  };

  // The drawer takes room from the box: the open card stays in view.
  useEffect(() => {
    if (openId && box) box.querySelector(`[data-board-item="${CSS.escape(openId)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openId, box, view.width]);

  const template = { gridTemplateColumns: `repeat(${columns.length}, minmax(${COLUMN}rem, 1fr))` };
  const scrolled = view.step * PITCH;

  return (
    <section aria-label="Board">
      <div
        ref={setBox}
        data-board=""
        className="overflow-auto rounded-md border border-border bg-canvas"
        style={{ height: room ?? '100dvh' }}
        onScroll={(event) => {
          const step = Math.floor(event.currentTarget.scrollTop / rem.current / PITCH);
          setView((now) => (now.step === step ? now : { ...now, step }));
        }}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        <div className="flex min-h-full flex-col px-1.5 pb-1.5" style={{ minWidth: `${columns.length * COLUMN + (columns.length - 1) * GAP + 0.75}rem` }}>
          <div className="sticky top-0 z-20 grid h-9 shrink-0 items-center gap-x-2 bg-canvas" style={template}>
            {columns.map(({ status, count }) => (
              <div key={status.name} data-testid="board-head" className="min-w-0 truncate px-2" title={status.known ? undefined : 'This status is not configured.'}>
                <GroupLabel count={count}>
                  <StatusLabel status={status.name} dim={!status.known} decorative />
                </GroupLabel>
                {!status.known && <span className="sr-only">This status is not configured.</span>}
              </div>
            ))}
          </div>
          {lanes.map((lane, l) => (
            <div key={lane.key} className="grid flex-1 gap-x-2" style={template}>
              {columns.map(({ status }, c) => {
                const rows = cells[l]![c]!;
                const total = lane.cells[c]!.rows.length;
                const pinned = [stop, openId].map((id) => (id ? nav[l]!.cells[c]!.indexOf(id) : -1));
                return (
                  <div key={status.name} data-testid="board-cell" className="min-w-0 rounded-md bg-group px-1.5 pt-2">
                    {rows.length > 0 && (
                      <ul aria-label={`${status.name}, ${total} ${total === 1 ? 'card' : 'cards'}`} className="relative" style={{ height: `${rows.length * PITCH}rem` }}>
                        {drawnIndices(visibleRange(HEAD + PAD, rows.length, scrolled, view.height + PITCH), pinned).map((i) => {
                          const row = rows[i]!;
                          return (
                            <BoardCard
                              key={row.id}
                              row={row}
                              parent={parentOf(row)}
                              open={row.id === openId}
                              tabbable={row.id === stop}
                              actions={menu(row)}
                              onOpen={onOpen}
                              index={i}
                              of={rows.length}
                              placed
                            />
                          );
                        })}
                      </ul>
                    )}
                    {rows.length < total && (
                      <div className="flex flex-col items-start gap-1 px-1 py-2">
                        <Text variant="meta">
                          {rows.length} of {total}, newest first
                        </Text>
                        <Button appearance="link" onClick={() => onShowAll(status.name)}>
                          Show all in the list
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
