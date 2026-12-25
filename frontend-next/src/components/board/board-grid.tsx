import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { BoardCard } from '@/components/board/board-card';
import { BoardFoot } from '@/components/board/board-foot';
import type { BoardListProps } from '@/components/board/board-list';
import { LaneHead } from '@/components/board/lane-head';
import { StatusLabel } from '@/components/item/status-label';
import { useRoomBelow } from '@/components/items-table/use-fill-height';
import { GroupLabel } from '@/components/ui/group-label';
import { CELL_PAD, drawnIndices, firstTarget, keptTarget, LANE_GAP, laneLayout, nextTarget, PITCH, shownRows, visibleRange, type NavLane } from '@/lib/board';
import { interaction, type InteractionId } from '@/lib/interactions';
import { useFold } from '@/lib/use-fold';

export interface BoardGridProps extends BoardListProps {
  /** The lanes that start open, until a person folds or unfolds one. */
  expanded: ReadonlySet<string>;
  /** A search is on: every lane is open and nothing folds. */
  locked: boolean;
  /** Escape on a card: `true` when there was something to leave. */
  onEscape: () => boolean;
}

const KEYS: readonly InteractionId[] = ['board.column', 'board.across', 'board.ends', 'board.open', 'board.escape'];
/** The least the board takes, so a low window does not scroll the page. */
const LEAST = 240;
// In rem: the column heads that stick to the top, the least width of a column and the gap between two columns.
const HEAD = 2.25;
const COLUMN = 15;
const GAP = 0.5;

const targetOf = (box: Element, key: string) => box.querySelector<HTMLElement>(`[data-board-key="${CSS.escape(key)}"] [data-board-target]`);
const keyOf = (from: Element) => from.closest('[data-board-key]')?.getAttribute('data-board-key') ?? undefined;

/**
 * The columns of the Board in one box that scrolls both ways, the column heads at its top, the lanes under them. Only the cards in
 * view are in the DOM, with the current and the open one; a cell keeps its full height. The board is one tab stop, the current card
 * or lane head; the arrows, Home and End move it, also to a card that was not drawn, and the focus stays on the item when the board
 * changes.
 */
export function BoardGrid({ columns, lanes, parentOf, menu, openId, onOpen, onShowAll, expanded, locked, onEscape }: BoardGridProps) {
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

  const folds = useFold(expanded, locked);
  // The cells of lanes that show all their cards, as `lane\nstatus`.
  const [more, setMore] = useState<ReadonlySet<string>>(() => new Set());
  const cellId = (lane: string, status: string) => `${lane}\n${status}`;
  const cells = useMemo(() => lanes.map((lane) => lane.cells.map((cell, c) => shownRows(cell, more.has(cellId(lane.key, columns[c]!.status.name))))), [lanes, columns, more]);
  const isOpen = lanes.map((lane) => !lane.heading || locked || folds.expanded.has(lane.key));
  const layout = laneLayout(
    lanes.map((lane, l) => ({ open: isOpen[l]!, cells: lane.cells.map((cell, c) => ({ shown: cells[l]![c]!.length, foot: cell.rows.length > cell.cap })) })),
    HEAD
  );
  const ids = useMemo(() => cells.map((lane) => lane.map((rows) => rows.map((row) => row.id))), [cells]);
  const nav: NavLane[] = lanes.map((lane, l) => ({ head: lane.heading ? `#${lane.key}` : null, open: isOpen[l]!, cells: ids[l]! }));

  // The current card or head: the one with the focus, kept when it goes elsewhere, else its neighbour.
  const [current, setCurrent] = useState<string | null>(null);
  const previous = useRef(nav);
  const stop = current === null ? firstTarget(nav) : keptTarget(previous.current, nav, current);
  useLayoutEffect(() => {
    previous.current = nav;
    if (current !== null && stop !== current) setCurrent(stop ?? null);
  });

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
    for (const lane of ids) {
      const at = lane.findIndex((cell) => cell.includes(key));
      if (at >= 0) column.current = at;
    }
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
    const key = keyOf(from)!;
    // On a lane head left and right fold and unfold, never by a held key.
    if (key.startsWith('#') && interaction('board.fold').keys!.includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) folds.setOpen(key.slice(1), event.key === 'ArrowRight');
      return;
    }
    const id = KEYS.find((entry) => interaction(entry).keys!.includes(event.key));
    if (!id) return;
    if (id === 'board.open') {
      // The button opens or folds by itself; a held key must not.
      if (event.repeat) event.preventDefault();
      return;
    }
    if (id === 'board.escape') {
      if (onEscape()) event.preventDefault();
      return;
    }
    event.preventDefault();
    const next = nextTarget(nav, key, event.key, column.current);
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
          <div className="sticky top-0 z-20 grid shrink-0 items-center gap-x-2 bg-canvas" style={{ ...template, height: `${HEAD}rem` }}>
            {columns.map(({ status, count }) => (
              <div key={status.name} data-testid="board-head" className="min-w-0 truncate px-2" title={status.known ? undefined : 'This status is not configured.'}>
                <GroupLabel count={count}>
                  <StatusLabel status={status.name} dim={!status.known} decorative />
                </GroupLabel>
                {!status.known && <span className="sr-only">This status is not configured.</span>}
              </div>
            ))}
          </div>
          {lanes.map((lane, l) => {
            const { heading } = lane;
            const item = heading?.item;
            return (
              <div key={lane.key} className={heading ? 'shrink-0' : 'flex flex-1 flex-col'} style={heading && { marginBottom: `${LANE_GAP}rem` }}>
                {heading && (
                  <LaneHead
                    heading={heading}
                    laneKey={lane.key}
                    open={isOpen[l]!}
                    tabbable={stop === `#${lane.key}`}
                    onToggle={() => folds.setOpen(lane.key, !isOpen[l])}
                    actions={item && menu(item)}
                    current={item !== undefined && item.id === openId}
                    width={view.width - 16}
                  />
                )}
                {isOpen[l] && (
                  <div className={heading ? 'grid gap-x-2' : 'grid flex-1 gap-x-2'} style={heading ? { ...template, height: `${layout[l]!.height}rem` } : template}>
                    {columns.map(({ status }, c) => {
                      const rows = cells[l]![c]!;
                      const total = lane.cells[c]!.rows.length;
                      const pinned = [stop, openId].map((id) => (id ? ids[l]![c]!.indexOf(id) : -1));
                      const id = cellId(lane.key, status.name);
                      const top = heading ? layout[l]!.cards : HEAD + CELL_PAD;
                      return (
                        <div key={status.name} data-testid="board-cell" className="min-w-0 rounded-md bg-group px-1.5" style={{ paddingTop: `${CELL_PAD}rem` }}>
                          {rows.length > 0 && (
                            <ul
                              aria-label={`${status.name}${heading ? ` in “${heading.label}”` : ''}, ${total} ${total === 1 ? 'card' : 'cards'}`}
                              className="relative"
                              style={{ height: `${rows.length * PITCH}rem` }}
                            >
                              {drawnIndices(visibleRange(top, rows.length, scrolled, view.height + PITCH), pinned).map((i) => {
                                const row = rows[i]!;
                                return (
                                  <BoardCard
                                    key={row.id}
                                    row={row}
                                    parent={row.parentId === lane.key ? undefined : parentOf(row)}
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
                          {total > lane.cells[c]!.cap && (
                            <div className={heading ? 'flex h-11 items-center px-1' : 'flex flex-col items-start gap-1 px-1 py-2'}>
                              <BoardFoot
                                shown={rows.length}
                                total={total}
                                open={more.has(id)}
                                onToggle={heading && (() => setMore((now) => new Set(now.has(id) ? [...now].filter((each) => each !== id) : [...now, id])))}
                                onShowAll={() => onShowAll(status.name)}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
