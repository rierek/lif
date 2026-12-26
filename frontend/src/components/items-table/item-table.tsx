import { CircleDot } from 'lucide-react';
import { isFiltered } from '@/components/find/facet-state';
import { focusLost } from '@/lib/focus-back';
import { focusMain } from '@/lib/use-return-focus';
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { Column, RowAction } from '@/components/data-table/data-table-model';
import { DataView, type DataViewState } from '@/components/data-view/data-view';
import { blockedStore } from '@/lib/blocked';
import { mergeOrder, moveColumn, writtenOrder } from '@/lib/column-order';
import { idTailStart } from '@/lib/split-id';
import type { Row } from '@/lib/live-store';
import type { ItemAction } from '@/lib/interaction-core';
import { useConnectionState } from '@/lib/use-items';
import { useNarrowArea } from '@/lib/use-narrow';
import { arrowKey } from '@/lib/single-keys';
import { GroupLabel } from '@/components/ui/group-label';
import { Stack } from '@/components/ui/stack';
import { useWorkflow } from '@/lib/workflow';
import { itemTableColumns, ofItem } from './columns';
import { BlockedGlyph } from '@/components/item/blocked-glyph';
import { Icon } from '@/components/ui/icon';
import { PriorityLabel } from '@/components/item/priority-label';
import { StatusLabel } from '@/components/item/status-label';
import { TypeGlyph } from '@/components/item/type-glyph';
import { Text } from '@/components/ui/text';
import { buildLines, checkedKeys, lineKey, pickChecked, type Line } from './model';
import { useFillHeight } from './use-fill-height';

/** The height of an item row under a fine pointer, its border with it: a virtual list scrolls to a row by it, so it must be the real one. */
const ROW_HEIGHT = 38;
/** Below this width in rem the status name takes too much from the title, so it gives way to its glyph: a list of 412 px keeps 60 % for the title. */
const TIGHT_REM = 26;
const NONE: ReadonlySet<string> = new Set();
/** The scroll box height until the page has measured the room below it. */
const FALLBACK_HEIGHT = 'min(calc(100vh - 12rem), 600px)';

/** An entry of the item menu as the table takes it. */
const rowAction = ({ disabled, run, items, ...action }: ItemAction): RowAction<unknown> => ({ ...action, reason: disabled, items: items?.map(rowAction), run: (_row, trigger) => run(trigger) });

export interface ItemTableProps {
  /** The rows to show, in the order of the view (`orderRows`). */
  rows: readonly Row[];
  /** The store holds no row yet. */
  loading: boolean;
  /** A search, facet, flag or scope narrows `rows`; the table then draws no sections. */
  filtered: boolean;
  /** The data view state: sort, hidden columns, scroll position of the view. */
  state: DataViewState;
  /** A change of the view in the table (a column sort or hide). */
  onStateChange: (state: DataViewState) => void;
  /** The actions of the menu of an item row (`itemActions`): Edit, Scope, Complete, Scrap, Delete; `trigger` of `run` is the menu button. */
  actions: (row: Row) => readonly ItemAction[];
  /** The number of checked rows where the menu of `row` is theirs and not its own (D108): its head line then counts them. */
  checkedInMenu?: (row: Row) => number | undefined;
  /** What the table shows for no row. */
  empty: ReactNode;
  /** The ID of the open item: its row is marked selected, whether or not the rows include it. */
  selected: string | null;
  /** Click or Enter on an item row. While rows are checked a click toggles the row instead; Enter still opens. */
  onOpen: (id: string) => void;
  /** The checked item IDs. */
  checked?: ReadonlySet<string>;
  /** With this the rows have boxes: one per item, one per section for its items, and "Select all" for the whole result. */
  onCheckedChange?: (checked: ReadonlySet<string>) => void;
  /** What the column heads take from the page. */
  heads: TableHeads;
}

/** What the column heads of the table take from the page: the values of their filters and the order of the columns. */
export interface TableHeads {
  /** The rows the toolbar counts and its fields: a head filters with the values of the Filter button. */
  filter: { rows: readonly Row[]; columns: readonly Column<Row>[] };
  /** The order of the columns as the view holds it; empty: the default order. */
  order: readonly string[];
  onOrder: (order: readonly string[]) => void;
  /** "Search titles…" in the menu of the Title head: the search field takes the focus and looks in titles alone (`false`: it could not). */
  onSearchTitles?: () => boolean;
  /** Why "Search titles…" is off (the bulk bar lies over the search field). */
  searchTitlesOff?: string;
}

/**
 * The items in the FEK data-view: virtual rows, sections by configured status until a person sorts or narrows. A section heading folds:
 * click or Enter on its row, and ArrowLeft folds it, ArrowRight unfolds it, like the Roadmap tree. Space folds it too while
 * the table has no boxes; with boxes (`onCheckedChange`) Space on a row checks it, on a heading its whole section.
 * The host (the items page) has already searched and filtered `rows`.
 */
export function ItemTable({ rows, loading, filtered, state, onStateChange, actions, checkedInMenu, empty, selected, onOpen, checked = NONE, onCheckedChange, heads }: ItemTableProps) {
  const workflow = useWorkflow();
  // The Blocked column sorts by the server's set: a new set gives new columns, so a sort by it follows.
  const blocked = useSyncExternalStore(blockedStore.subscribe, blockedStore.getIds);
  // A narrow list hides the Blocked column: the status cell then carries the glyph, so a phone keeps the mark.
  const blockedHidden = state.hidden.includes('blocked');
  const connection = useConnectionState();
  const stale = connection === 'stale';
  const root = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((element: HTMLDivElement | null) => {
    root.current = element;
    setArea(element);
  }, []);
  // The list beside the drawer: the title shortens first, then the status is its glyph alone.
  const tight = useNarrowArea(area, TIGHT_REM);
  const maxHeight = useFillHeight(root, FALLBACK_HEIGHT);
  const columns = useMemo(() => {
    const cells: Partial<Record<string, (line: Line) => ReactNode>> = {
      // Beside the drawer the column is as narrow as this glyph; the Blocked mark then stands before the title.
      status: ofItem(
        (l) => (
          <>
            <StatusLabel status={l.row.status} glyphOnly={tight} /> {blockedHidden && !tight && <BlockedGlyph id={l.row.id} />}
          </>
        ),
        null
      ),
      // The roadmap's cells (ItemRow): the type as its glyph, the ID in mono, the status as glyph and name. The ID takes
      // `text-dim`, not the faint colour of its role: a selected row lies on the brand wash, where faint text misses AA.
      type: ofItem((l) => <TypeGlyph type={l.row.type} />, null),
      id: ofItem((l) => (
        <Text variant="id" tone="dim" truncate keepEnd={idTailStart(l.row.id)} title={l.row.id}>
          {l.row.id}
        </Text>
      ), null),
      blocked: ofItem((l) => <BlockedGlyph id={l.row.id} />, null),
      priority: ofItem((l) => <PriorityLabel priority={l.row.priority} />, null),
      // `data-id` marks the row for the focus return after the side sheet closes (use-return-focus.ts).
      title: ofItem(
        (l) => (
          <>
            {tight && blockedHidden && <BlockedGlyph id={l.row.id} />}{' '}
            <Text variant="body" title={l.row.title} data-testid="title" data-id={l.row.id}>
              {l.row.title}
            </Text>
          </>
        ),
        null
      )
    };
    const built = itemTableColumns(workflow, blocked);
    const byId = new Map(built.map((column) => [column.id, column]));
    const ordered = mergeOrder(
      built.map((column) => column.id),
      heads.order
    ).flatMap((id) => byId.get(id) ?? []);
    return ordered.map((column) => ({
      ...column,
      // Room for the status glyph alone, in the cells and in the head.
      ...(tight && column.id === 'status' && { width: 40, headGlyph: <Icon glyph={CircleDot} /> }),
      cell: cells[column.id]
    }));
  }, [workflow, blocked, blockedHidden, tight, heads.order.join('\n')]);

  const moveColumnBy = (id: string, step: 1 | -1) => {
    const defaults = itemTableColumns(workflow, blocked).map((column) => column.id);
    const shown = columns.map((column) => column.id).filter((column) => !state.hidden.includes(column));
    heads.onOrder(writtenOrder(moveColumn(mergeOrder(defaults, heads.order), id, step, shown), defaults));
  };
  const columnFilter = (id: string) =>
    heads.filter.columns.some((column) => column.id === id && column.facet) ? { ...heads.filter, id, state, onChange: onStateChange } : undefined;
  const columnActions = (id: string) => (id === 'title' && heads.onSearchTitles ? [{ label: 'Search titles…', off: heads.searchTitlesOff, focus: heads.onSearchTitles }] : undefined);

  const sections = state.sort.length === 0 && !filtered;
  const [headOpen, setHeadOpen] = useState(false);
  // The folded sections, like the folds of the Roadmap tree: the table keeps them while it is on screen.
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const setFolded = (status: string, folding: boolean) => setCollapsed(folding ? [...collapsed, status] : collapsed.filter((name) => name !== status));
  const lines = useMemo(
    // Without any item there is no section either: the table says so instead.
    () => (sections && rows.length > 0 ? buildLines(workflow, rows, collapsed) : rows.map((row): Line => ({ kind: 'item', row }))),
    [workflow, rows, sections, collapsed]
  );

  // The table calls onSelect for a click and for Enter: this tells them apart (a click toggles while rows are checked).
  const clicked = useRef(false);
  const shownKeys = useMemo(() => checkedKeys(lines, checked), [lines, checked]);
  const select = (line: Line) => {
    if (line.kind === 'section') return setFolded(line.status.name, line.open);
    if (!clicked.current || checked.size === 0 || !onCheckedChange) return onOpen(line.row.id);
    const next = new Set(checked);
    if (!next.delete(line.row.id)) next.add(line.row.id);
    onCheckedChange(next);
  };

  // Section keys on the focused row, as in the Roadmap tree: ArrowLeft folds, ArrowRight unfolds.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const folding = { ArrowLeft: true, ArrowRight: false }[arrowKey(event)];
    const status = (event.target as HTMLElement).querySelector<HTMLElement>('[data-status]')?.dataset.status;
    if (folding === undefined || !status) return;
    event.preventDefault();
    if (collapsed.includes(status) !== folding) setFolded(status, folding);
  };

  return (
    <Stack
      ref={attach}
      onKeyDown={onKeyDown}
      onClickCapture={() => (clicked.current = true)}
      onKeyDownCapture={() => (clicked.current = false)}
      tone={stale ? 'dim' : 'default'}
      data-stale={stale || undefined}
    >
      <DataView
        label="Items"
        actionsOnHover
        rows={lines}
        columns={columns}
        rowKey={lineKey}
        labels={{ loading: 'Loading items' }}
        // The focus sits on the row, so the heading row says its fold state and count itself (beans-dz5r).
        rowLabel={(line) => (line.kind === 'section' ? `${line.status.name}, ${line.count} ${line.count === 1 ? 'item' : 'items'}, ${line.open ? 'expanded' : 'collapsed'}` : undefined)}
        rowSurface={(line) => (line.kind === 'section' ? 'group' : undefined)}
        // A section line heads its status across the row, behind its box, whatever columns a person moves or hides.
        heading={(line) =>
          line.kind === 'section' ? (
            <GroupLabel count={line.count} expanded={line.open} data-testid="section" data-status={line.status.name} data-count={line.count}>
              <StatusLabel status={line.status.name} />
            </GroupLabel>
          ) : undefined
        }
        columnFilter={columnFilter}
        columnActions={columnActions}
        onMoveColumn={moveColumnBy}
        viewState={state}
        onViewStateChange={onStateChange}
        narrowed
        // The page has ordered the rows (`order.ts`); the heads only show by what.
        presorted
        toolbarRow={false}
        // Under a coarse pointer a row is a 44 px target, with a box or without (a phone).
        virtual={{ rowHeight: matchMedia('(pointer: coarse)').matches ? 45 : ROW_HEIGHT, maxHeight }}
        state={loading ? 'loading' : 'ready'}
        rowActions={(line) =>
          line.kind === 'item'
            ? actions(line.row).map(rowAction)
            : []
        }
        menuHeading={(line) => {
          if (line.kind !== 'item') return undefined;
          const count = checkedInMenu?.(line.row);
          return count ? { text: `${count} selected items`, always: true } : { text: `“${line.row.title}”` };
        }}
        selected={selected}
        onSelect={select}
        checked={shownKeys}
        onCheckedChange={onCheckedChange && ((next) => onCheckedChange(pickChecked(lines, checked, shownKeys, next)))}
        checkable={(line) => line.kind === 'item' || line.ids.length > 0}
        checkInRange={(line) => line.kind === 'item'}
        checkLabel={(line) => (line.kind === 'item' ? `Select ${line.row.title}` : `Select all ${line.status.name}`)}
        checkMixed={(line) => line.kind === 'section' && !shownKeys.has(lineKey(line)) && line.ids.some((id) => checked.has(id))}
        checkVisibility="when-needed"
        // A cleared filter leaves no rows until the server has answered: the head also stays while its menu is open, with nothing
        // below it while there is no search or filter to report on.
        empty={headOpen && !isFiltered(state) ? null : empty}
        keepHead={headOpen || Object.keys(state.facets).length > 0}
        onHeadMenuChange={(open) => {
          setHeadOpen(open);
          // The table gives way once the menu has closed over no rows: the focus goes to what stands in its place.
          // An entry that moved the focus itself ("Search titles…") keeps it: only a lost focus moves.
          if (!open && rows.length === 0 && Object.keys(state.facets).length === 0) requestAnimationFrame(() => focusLost() && focusMain());
        }}
      />
    </Stack>
  );
}
