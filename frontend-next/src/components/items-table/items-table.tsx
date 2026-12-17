import { useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Column } from '@/components/data-table/data-table';
import { DataView, type DataViewState } from '@/components/data-view/data-view';
import type { Row } from '@/lib/live-store';
import { isOwnSort } from '@/lib/order';
import { useConnectionState } from '@/lib/use-items';
import { StatusBadge, TypeBadge, PriorityBadge } from '@/lib/workflow-badge';
import { useWorkflow, type Entry, type Workflow } from '@/lib/workflow';
import { TitleCell } from './title-cell';
import { buildLines, lineKey, type Line } from './model';
import { useFillHeight } from './use-fill-height';

const ROW_HEIGHT = 37;
/** Narrow: two title lines (40 px) and the line of facts (18 px) fit the 59 px left after padding and border; the row stays above 44 px. */
const NARROW_ROW_HEIGHT = 76;
/** The scroll box height until the page has measured the room below it. */
const FALLBACK_HEIGHT = 'min(calc(100vh - 12rem), 600px)';
const names = (entries: readonly Entry[]) => entries.map((entry) => entry.name);
/** The heading of a status section; it spans the row, so it needs no column of its own. */
const sectionHeading = (line: Line) =>
  line.kind === 'section' ? (
    <span data-testid="section" data-status={line.status.name} data-count={line.count} className="font-semibold">
      <StatusBadge status={line.status.name} /> <span className="text-text-muted">{line.count}</span>
    </span>
  ) : undefined;
const ofItem = <V,>(get: (line: Line & { kind: 'item' }) => V, other: V) => (line: Line) => (line.kind === 'item' ? get(line) : other);

/** A row without a priority has the project's default; both read as the default. */
const isDefaultPriority = (row: Row, workflow: Workflow) => (row.priority || workflow.defaults.priority) === workflow.defaults.priority;

/** The table's columns. The page also hands them to the Columns menu in its bar. */
export function itemsColumns(workflow: Workflow): Column<Line>[] {
  return [
      {
        id: 'status',
        title: 'Status',
        width: 140,
        order: names(workflow.statuses),
        value: ofItem((l) => l.row.status, null),
        cell: ofItem((l) => <StatusBadge status={l.row.status} />, null)
      },
      {
        id: 'type',
        title: 'Type',
        width: 110,
        order: names(workflow.types),
        value: ofItem((l) => l.row.type, null),
        cell: ofItem((l) => <TypeBadge type={l.row.type} />, null)
      },
      {
        id: 'priority',
        title: 'Priority',
        width: 120,
        order: names(workflow.priorities),
        value: ofItem((l) => l.row.priority, null),
        // The default priority is the norm: its cell stays empty so a different one stands out.
        cell: ofItem((l) => (isDefaultPriority(l.row, workflow) ? null : <PriorityBadge priority={l.row.priority} />), null)
      },
      { id: 'id', title: 'ID', width: 130, scale: 'nominal', value: ofItem((l) => l.row.id, null) },
      {
        id: 'title',
        title: 'Title',
        value: ofItem((l) => l.row.title, null),
        cell: ofItem((l) => <TitleCell id={l.row.id} title={l.row.title} />, null)
      },
      // The tag facet of the page needs a column; it is hidden until a person shows it.
      {
        id: 'tags',
        title: 'Tags',
        width: 200,
        hidden: true,
        value: ofItem((l) => l.row.tags.join(', '), null),
        facet: (line) => (line.kind === 'item' ? line.row.tags : [])
      }
  ];
}

export interface ItemsTableProps {
  /** The rows to show, in the order of the view (`orderRows`). */
  rows: readonly Row[];
  /** `itemsColumns`; the page keeps them to build the Columns menu of its bar. */
  columns: readonly Column<Line>[];
  /** The store holds no row yet. */
  loading: boolean;
  /** A search, facet, flag or scope narrows `rows`; the table then draws no sections. */
  filtered: boolean;
  state: DataViewState;
  onStateChange: (state: DataViewState) => void;
  /** The IDs a person can scope the view to (items with children). */
  scopable: ReadonlySet<string>;
  onScope: (id: string) => void;
  /** What the table shows for no row. */
  empty: ReactNode;
  /** The ID of the open item: its row is marked selected, whether or not the rows include it. */
  selected: string | null;
  /** Click or Enter on an item row. */
  onOpen: (id: string) => void;
  /** The IDs of the checked rows (the desk only: without `onCheckedChange` the table has no checkboxes). */
  checked?: ReadonlySet<string>;
  onCheckedChange?: (checked: ReadonlySet<string>) => void;
  /** A narrow list area (the phone): one column, the title on two lines, hidden columns as a muted line below it. */
  narrow?: boolean;
}

/** Where the Status column goes when it is not a column: in the section headings while grouped, under the title on a phone. Undefined: it is a column. */
export function statusElsewhere(state: DataViewState, filtered: boolean, narrow: boolean): string | undefined {
  if (state.sort.length === 0 && !filtered) return 'Shown in the group headings';
  return narrow ? 'Shown under the title' : undefined;
}

/**
 * The items in the FEK data-view: virtual rows, sections by configured status until a person sorts or narrows.
 * The host (the items page) has already searched and filtered `rows`.
 */
export function ItemsTable({ rows, columns, loading, filtered, state, onStateChange, scopable, onScope, empty, selected, onOpen, checked, onCheckedChange, narrow = false }: ItemsTableProps) {
  const workflow = useWorkflow();
  const stale = useConnectionState() === 'stale';
  const root = useRef<HTMLDivElement>(null);
  const maxHeight = useFillHeight(root, FALLBACK_HEIGHT);
  // The table calls `onSelect` for a click and for Enter alike. With rows checked a click toggles the row and Enter opens it, so the
  // last event tells which it is: a click or a key press sets the flag (capture phase) before the row's handler runs.
  const clicked = useRef(false);
  const checking = onCheckedChange !== undefined && checked !== undefined && checked.size > 0;
  const select = (id: string) => {
    if (!checking || !clicked.current) return onOpen(id);
    const next = new Set(checked);
    if (!next.delete(id)) next.add(id);
    onCheckedChange(next);
  };

  const sections = state.sort.length === 0 && !filtered;
  // The page orders the rows by its own keys (`order.ts`); the table keeps that order and sorts only by a column it has.
  const own = isOwnSort(state.sort);
  // The section headings carry the status, and a phone puts it under the title: the Status column shows only where neither is so. The state keeps what a person chose.
  const dropped = statusElsewhere(state, filtered, narrow) !== undefined && !state.hidden.includes('status');
  const view = useMemo(
    () => ({ ...state, sort: own ? [] : state.sort, hidden: dropped ? [...state.hidden, 'status'] : state.hidden }),
    [own, state, dropped]
  );
  const change = (next: DataViewState) =>
    onStateChange({
      ...next,
      sort: own && next.sort.length === 0 ? state.sort : next.sort,
      hidden: dropped ? next.hidden.filter((id) => id !== 'status') : next.hidden
    });
  // Narrow, the columns a phone hides come back as one muted line under the title.
  const shown = useMemo(() => {
    if (!narrow) return columns;
    const hidden = new Set(view.hidden);
    const meta = (row: Row) =>
      [
        hidden.has('id') && row.id,
        hidden.has('type') && row.type,
        hidden.has('priority') && !isDefaultPriority(row, workflow) && row.priority,
        !sections && hidden.has('status') && row.status
      ]
        .filter(Boolean)
        .join(' · ');
    return columns.map((column) =>
      column.id === 'title' ? { ...column, cell: ofItem((l) => <TitleCell id={l.row.id} title={l.row.title} meta={meta(l.row)} />, null) } : column
    );
  }, [narrow, columns, view.hidden, sections, workflow]);
  const lines = useMemo(
    () => (sections ? buildLines(workflow, rows) : rows.map((row): Line => ({ kind: 'item', row }))),
    [workflow, rows, sections]
  );

  return (
    <div
      ref={root}
      data-stale={stale || undefined}
      className={stale ? 'opacity-60' : undefined}
      onClickCapture={() => (clicked.current = true)}
      onKeyDownCapture={() => (clicked.current = false)}
    >
      <DataView
        label="Items"
        rows={lines}
        columns={shown}
        rowKey={lineKey}
        heading={sectionHeading}
        viewState={view}
        onViewStateChange={change}
        narrowed
        toolbarRow={false}
        virtual={{ rowHeight: narrow ? NARROW_ROW_HEIGHT : ROW_HEIGHT, headingHeight: ROW_HEIGHT, maxHeight }}
        state={loading ? 'loading' : 'ready'}
        actionsOnHover
        rowActions={(line) => {
          if (line.kind !== 'item') return [];
          const id = line.row.id;
          return [
            // A click toggles the check while rows are checked; Open is the way to the drawer from the mouse then.
            ...(checking ? [{ id: 'open', label: 'Open', run: () => onOpen(id) }] : []),
            ...(scopable.has(id) ? [{ id: 'scope', label: 'Scope to this item', run: () => onScope(id) }] : [])
          ];
        }}
        selected={selected}
        onSelect={(line) => line.kind === 'item' && select(line.row.id)}
        checked={checked}
        onCheckedChange={onCheckedChange}
        checkLabel={(line) => (line.kind === 'item' ? `Select ${line.row.title}` : '')}
        empty={empty}
      />
    </div>
  );
}
