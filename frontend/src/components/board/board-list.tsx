import { ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ArchiveAll } from '@/components/board/archive-all';
import { BoardCard } from '@/components/board/board-card';
import { BoardFoot } from '@/components/board/board-foot';
import { columnEntries, columnName } from '@/components/board/column-entries';
import { ColumnMenu } from '@/components/column-menu/column-menu';
import { useColumnHeads } from '@/components/column-menu/use-column-heads';
import { Announce } from '@/components/ui/announce';
import { Button } from '@/components/ui/button';
import { Section } from '@/components/ui/section';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { drawnIndices, PITCH, shownRows, visibleRange, type BoardColumn, type BoardLane } from '@/lib/board';
import type { ItemAction } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';
import { boardPlaces, useBoardFocus } from '@/lib/use-board-focus';

/** What the board draws, as a list here and as a grid in BoardGrid, and what a person does with it. */
export interface BoardListProps {
  /** The columns in their order, each with its count. */
  columns: readonly BoardColumn[];
  /** The lanes with one cell per column; a board without groups has one. */
  lanes: readonly BoardLane[];
  /** The title of the parent of a card, when the board knows it. */
  parentOf: (row: Row) => string | undefined;
  /** The entries of the menu of a card, or of the container of a lane. */
  menu: (row: Row) => readonly ItemAction[];
  /** The item open in the drawer. */
  openId: string | null;
  /** A press on a card. */
  onOpen: (id: string) => void;
  /** "Show all in the list" of a column or of a capped one. */
  onShowAll: (status: string) => void;
  /** "Move left" (-1) and "Move right" (1) of a column menu: past the next shown column. */
  onMoveColumn: (status: string, step: 1 | -1) => void;
  /** "Hide column" of a column menu. */
  onHideColumn: (status: string) => void;
  /** "Archive all" of a finished column with cards; without it there is none. */
  archive?: ColumnArchive;
}

/** What "Archive all" asks of the page about the cards of one column. */
export interface ColumnArchive {
  off: (rows: readonly Row[]) => string | undefined;
  busy: (rows: readonly Row[]) => boolean;
  run: (ids: readonly string[], opener: HTMLElement) => void;
}

/** The cards of a column in all shown lanes, those behind the cap too: what the head counts. */
export const columnRows = (lanes: readonly BoardLane[], column: number): Row[] => lanes.flatMap((lane) => lane.cells[column]!.rows);

interface WindowedCardsProps {
  /** The name of the list. */
  label: string;
  rows: readonly Row[];
  /** The cards that stay drawn wherever the page is scrolled: they hold the focus or are next to it. */
  pinned: readonly (string | null | undefined)[];
  card: (row: Row, index: number) => ReactNode;
}

/** The cards of one lane in the picked status, of full height: only those in view of the window are in the DOM, with the pinned. */
function WindowedCards({ label, rows, pinned, card }: WindowedCardsProps) {
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const [[first, end], setRange] = useState<[number, number]>([0, 0]);
  const read = useRef(() => {});
  read.current = () => {
    if (!list) return;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const next = visibleRange(0, rows.length, -list.getBoundingClientRect().top / rem, window.innerHeight / rem);
    setRange((now) => (now[0] === next[0] && now[1] === next[1] ? now : next));
  };
  // Read after every render too: cards or lanes above may have moved the list.
  useLayoutEffect(() => read.current());
  useLayoutEffect(() => {
    if (!list) return;
    const onMove = () => read.current();
    const observer = new ResizeObserver(onMove);
    observer.observe(list);
    window.addEventListener('scroll', onMove, { capture: true, passive: true });
    window.addEventListener('resize', onMove);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onMove, { capture: true });
      window.removeEventListener('resize', onMove);
    };
  }, [list]);
  const kept = pinned.map((id) => (id ? rows.findIndex((row) => row.id === id) : -1));
  return (
    <ul ref={setList} aria-label={label} className="relative" style={{ height: `${rows.length * PITCH}rem` }}>
      {drawnIndices([Math.min(first, rows.length), Math.min(end, rows.length)], kept).map((i) => card(rows[i]!, i))}
    </ul>
  );
}

/**
 * The Board on a phone: one status at a time. A strip of all statuses with their counts picks one, at first the first with a
 * card; its cards stand below in full width, in a section per lane. The page scrolls; nothing is dragged.
 */
export function BoardList({ columns, lanes, parentOf, menu, openId, onOpen, onShowAll, onMoveColumn, onHideColumn, archive }: BoardListProps) {
  const [address] = useState(() => window.location.search);
  // The strip starts where work is under way, else at the first status with a card: the first columns hold what is still to come.
  const [picked, setPicked] = useState(
    () => boardPlaces.get(address)?.status ?? (columns.find((column) => column.status.started && column.count > 0) ?? columns.find((column) => column.count > 0))?.status.name
  );
  // The keys of the lanes whose cell of the picked status shows all its cards.
  const [more, setMore] = useState<ReadonlySet<string>>(() => new Set());
  // A column that went away (hidden in another tab of the settings) gives way to the first one.
  const at = Math.max(0, columns.findIndex((column) => column.status.name === picked));
  const status = columns[at]?.status.name ?? '';
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  // Whether statuses of the strip lie outside to the right, and whether they ever did.
  const [stripGoesOn, setStripGoesOn] = useState(false);
  const [wentOn, setWentOn] = useState(false);
  if (stripGoesOn && !wentOn) setWentOn(true);
  useLayoutEffect(() => {
    const pressed = strip?.querySelector('[aria-pressed="true"]');
    // The status first, then its menu beside it.
    for (const part of [pressed, pressed?.nextElementSibling]) part?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // Once more when "More statuses" comes up: it takes its room from the strip. Not later, which would pull a scrolled strip back.
  }, [strip, status, wentOn]);
  const readStrip = () => setStripGoesOn(!!strip && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1);
  useLayoutEffect(readStrip);
  // Back to a board that was left: the same status at the same place.
  useLayoutEffect(() => {
    const place = boardPlaces.get(address);
    if (!place) return;
    boardPlaces.delete(address);
    window.scrollTo(place.scroll ?? {});
    // With the focus on the strip, which sticks in view, the page does not move it to the first card.
    document.querySelector<HTMLElement>('[data-board] [aria-pressed="true"]')?.focus({ preventScroll: true });
  }, [address]);
  const leave = (name: string) => {
    boardPlaces.set(address, { scroll: { left: 0, top: window.scrollY }, status: name });
    onShowAll(name);
  };
  // The cards of each lane in the picked status, as the focus and the list see them.
  const shown = lanes.map(({ key, cells }) => shownRows(cells[at]!, more.has(`${key}\n${status}`)));
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  boxRef.current = box;
  const heads = useColumnHeads(boxRef, columns.map(({ status }) => status.name), (name) => name, onMoveColumn, onHideColumn);
  const focus = useBoardFocus(box, shown.map((rows) => ({ head: null, open: true, cells: [rows.map((row) => row.id)] })), openId);
  // The current card and its neighbours stay drawn: Tab reaches them before the page has scrolled.
  const around = shown.flatMap((rows) => {
    const i = rows.findIndex((row) => row.id === focus.stop);
    return i < 0 ? [] : [rows[i - 1]?.id, rows[i]!.id, rows[i + 1]?.id];
  });
  const empty = columns[at]?.count === 0;
  const finished = archive && !empty && columns[at]?.status.archive ? columnRows(lanes, at) : undefined;
  const other = columns.find((column) => column.count > 0)?.status.name;
  const show = (name: string) => {
    flushSync(() => setPicked(name));
    // The button leaves with the empty status: the focus goes to the pressed one of the strip.
    strip?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  };
  return (
    <div ref={setBox} data-board="" className="flex scroll-mt-12 flex-col gap-3 pb-(--messages-cover,0px)" onFocus={focus.onFocus} onBlur={focus.onBlur}>
      <Announce>{heads.said}</Announce>
      {/* Stays under the header of the phone while the cards scroll: they carry no status. */}
      <div className="sticky top-12 z-20 flex items-center gap-1 bg-canvas">
        <div ref={setStrip} onScroll={readStrip} className="min-w-0 flex-1 overflow-x-auto py-1 [scrollbar-width:none]">
          {/* As wide as its options: the group clips what does not fit, the strip scrolls it. */}
          <div className="w-max">
            <ToggleGroup
              label="Status"
              options={columns.map((column) => ({ value: column.status.name, label: `${column.status.name} ${column.count}` }))}
              value={[status]}
              onValueChange={([name]) => {
                setPicked(name);
                // Picked from the stuck strip: the new status starts at its first card.
                if (box && box.getBoundingClientRect().top < 0) box.scrollIntoView();
              }}
              action={
                columns[at] && (
                  <ColumnMenu
                    name={columnName(status, columns[at].count)}
                    data-column-head={status}
                    entries={() =>
                      columnEntries({ columns, at, move: heads.move, hide: (name) => setPicked(heads.hide(name)!), onShowAll: leave })
                    }
                    className="size-(--control-height) justify-center rounded-none px-0"
                  />
                )
              }
            />
          </div>
        </div>
        {stripGoesOn && (
          <Button icon={ChevronRight} label="More statuses" tabIndex={-1} onClick={() => strip!.scrollBy({ left: strip!.clientWidth / 2 })} />
        )}
      </div>
      {empty && (
        <Stack align="start" gap={2}>
          <Text variant="body">No cards in {status}.</Text>
          {other && (
            <Button appearance="outline" onClick={() => show(other)}>
              Show {other}
            </Button>
          )}
        </Stack>
      )}
      {lanes.map(({ key, heading, cells }, l) => {
        const cell = cells[at]!;
        const id = `${key}\n${status}`;
        const rows = shown[l]!;
        const total = cell.rows.length;
        if (total === 0) return null;
        const cards = (
          <Stack gap={2}>
            <WindowedCards
              label={`${status}${heading ? ` in “${heading.label}”` : ''}, ${total} ${total === 1 ? 'card' : 'cards'}`}
              rows={rows}
              pinned={[...around, openId]}
              card={(row, i) => (
                <BoardCard
                  key={row.id}
                  row={row}
                  parent={row.parentId === key ? undefined : parentOf(row)}
                  open={row.id === openId}
                  tabbable
                  actions={menu(row)}
                  onOpen={onOpen}
                  index={i}
                  of={rows.length}
                  placed
                />
              )}
            />
            {total > cell.cap && (
              <Stack align="start" gap={1}>
                <BoardFoot
                  cell={`${status}${heading ? ` in “${heading.label}”` : ''}`}
                  shown={rows.length}
                  total={total}
                  open={more.has(id)}
                  onToggle={heading && (() => setMore((now) => new Set(now.has(id) ? [...now].filter((each) => each !== id) : [...now, id])))}
                  onShowAll={() => leave(status)}
                />
              </Stack>
            )}
          </Stack>
        );
        return heading ? (
          <Section key={key} title={heading.label} count={total} level="view">
            {cards}
          </Section>
        ) : (
          <div key={key}>{cards}</div>
        );
      })}
      {finished && (
        <Stack align="start" gap={1}>
          <ArchiveAll say status={status} count={finished.length} off={archive!.off(finished)} busy={archive!.busy(finished)} onArchive={(opener) => archive!.run(finished.map((row) => row.id), opener)} />
        </Stack>
      )}
    </div>
  );
}
