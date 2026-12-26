import { Archive, ArchiveX, Ban, CircleDot, Inbox, Rows3 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { headName } from '@/components/column-menu/column-menu';
import type { ColumnFilter } from '@/components/column-menu/column-menu-popup';
import { useColumnHeads } from '@/components/column-menu/use-column-heads';
import { toTableView, type DataViewState } from '@/components/data-view/data-view';
import type { ItemActions } from '@/components/item/item-menu';
import { ItemRow } from '@/components/item/item-row';
import { Button } from '@/components/ui/button';
import { GridCell, GridCellGroup, GridRow } from '@/components/ui/grid-row';
import { GroupLabel } from '@/components/ui/group-label';
import { Icon } from '@/components/ui/icon';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { TreeGrid, type TreeGridColumn } from '@/components/ui/tree-grid';
import type { ProgressById } from '@/lib/progress';
import { isDone, noteText, type RoadmapNode, type RoadmapRow } from '@/lib/roadmap';
import { useColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { SHEET } from '@/lib/focus-back';
import { endFocusMain, focusMain } from '@/lib/use-return-focus';
import { useTreeKeys } from '@/lib/use-tree-keys';
import { useWorkflow } from '@/lib/workflow';

/** The columns that sort, and whether their values filter too. */
const COLUMNS = [
  { id: 'title', label: 'Title', width: 'fill', filters: false, glyph: undefined },
  { id: 'id', label: 'ID', width: 'id', filters: false, glyph: undefined },
  { id: 'status', label: 'Status', width: 'status', filters: true, glyph: CircleDot },
  { id: 'blocked', label: 'Blocked', width: 'flag', filters: true, glyph: Ban }
] as const;

/** A button of the row under an open element without rows. */
export interface NoteAction {
  label: string;
  run: () => void;
  /** Why it is off. */
  disabled?: string;
}

/**
 * Brings a revealed row a quarter below the top and gives it the focus, once a closing drawer is gone: its column holds the page
 * until then. `turn`: a later decision about the focus (`endFocusMain`) stands.
 */
function bringUp(row: HTMLElement, turn: number, tries = 60): void {
  requestAnimationFrame(() => {
    if (document.querySelector(SHEET) && tries > 0) return bringUp(row, turn, tries - 1);
    row.style.scrollMarginTop = '25dvh';
    row.scrollIntoView({ block: 'start' });
    row.style.scrollMarginTop = '';
    focusMain(turn);
  });
}

/** The nearest of `node` and what stands above it that has a row. */
const shownUp = (node: RoadmapNode | undefined, rows: readonly RoadmapRow[]): string | undefined => {
  for (let at: RoadmapNode | null = node ?? null; at; at = at.parent) if (rows.some((row) => row.key === at!.key)) return at.key;
  return undefined;
};

type ItemRoadmapProps = {
  /** The rows as `src/lib/roadmap.ts` flattens them. */
  rows: readonly RoadmapRow[];
  /** The progress columns (bar, percentage, done of all) show. */
  progress: boolean;
  /** The numbers of the core by item ID; `null` before the first answer: the cells stay empty, and a row without rows claims nothing. */
  figures: ProgressById | null;
  /** The buttons of the row under an open element without rows; `Enter` on the row presses the first. */
  noteActions?: (row: RoadmapRow) => readonly NoteAction[];
  /** The item "Show in Roadmap" asked for: its row is brought a quarter below the top, focused and washed until the next key or press. A new `at` asks again. */
  reveal?: { key: string; at: number } | null;
  /** The item open in the side sheet: its row takes the current wash. */
  selected: string | null;
  /** A filter decides what is open: h goes to the parent instead of folding. */
  locked: boolean;
  /** Folds or unfolds a container row. */
  onToggle: (row: RoadmapRow, open: boolean) => void;
  /** Opens a leaf item. */
  onOpenItem: (id: string) => void;
  /** Escape: returns true when it cleared the search or closed the item. */
  onEscape: () => boolean;
  /** The data view: the heads sort and filter by it. */
  state: DataViewState;
  /** A sort or a filter picked in a head. */
  onChange: (state: DataViewState) => void;
  /** The rows the toolbar counts and its fields: a head filters with the values of the Filter button. */
  filter: Pick<ColumnFilter, 'rows' | 'columns'>;
  /** "Hide progress" of the Progress head. */
  onHideProgress: () => void;
  /** The menu of an item row; a row without one has an empty menu cell. */
  menu?: (row: RoadmapRow) => ItemActions | undefined;
  /** Told when the menu of a column head opens and when it closes: the page keeps the head while one is open. */
  onHeadMenuChange?: (open: boolean) => void;
};

/**
 * The roadmap: open release lines, then Unscheduled and the closed lines, each with its work as a tree of rows in aligned
 * columns (TreeGrid). One row holds the cursor and is the tab stop; the keys of `use-tree-keys.ts` move and fold it, Enter or a
 * click opens a leaf or folds a container.
 */
export function ItemRoadmap({ rows, progress, figures, selected, locked, onToggle, onOpenItem, onEscape, state, onChange, filter, onHideProgress, onHeadMenuChange, menu, noteActions, reveal }: ItemRoadmapProps) {
  const workflow = useWorkflow();
  const colouredTypeIcons = useColouredTypeIcons();
  const [cursor, setCursor] = useState<string | null>(null);
  // The node of the cursor row: where its row goes (a fold above it), the nearest one that still shows takes the cursor.
  const cursorNode = useRef<RoadmapNode>(undefined);
  const at = rows.find((r) => r.key === cursor);
  const current = at ? at.key : (shownUp(cursorNode.current, rows) ?? rows[0]?.key ?? null);
  useLayoutEffect(() => {
    if (at) cursorNode.current = at.node;
  });
  const elements = useRef(new Map<string, HTMLDivElement>());
  const want = useRef<ScrollLogicalPosition | null>(null);
  const rowRef = useCallback(
    (key: string) => (element: HTMLDivElement | null) => {
      if (element) elements.current.set(key, element);
      else elements.current.delete(key);
    },
    []
  );
  const moveTo = (key: string, block: ScrollLogicalPosition = 'nearest') => {
    want.current = block;
    setCursor(key);
  };
  const box = useRef<HTMLDivElement>(null);
  // Read before the commit, while the row with the focus still stands: another program may have deleted its item.
  const focused = box.current?.contains(document.activeElement) ? document.activeElement : null;
  const drawn = useRef(rows);

  // After a move the row exists with its final height: focus it and bring it into view.
  useLayoutEffect(() => {
    const block = want.current;
    const element = current ? elements.current.get(current) : undefined;
    if (!block || !element) return;
    want.current = null;
    // Only "Show in Roadmap" asks for `start`.
    if (block === 'start') return bringUp(element, endFocusMain());
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block });
  });
  // The focus left the page with its row: the nearest row above it that still shows takes it, and the tab stop with it.
  useLayoutEffect(() => {
    const before = drawn.current;
    drawn.current = rows;
    if (!focused || focused.isConnected || document.activeElement !== document.body) return;
    const key = focused.closest<HTMLElement>('[data-key]')?.dataset.key;
    const up = shownUp(before.find((row) => row.key === key)?.node, rows) ?? current;
    if (up) moveTo(up);
  });

  const [washed, setWashed] = useState<string | null>(null);
  // Also read by the return of the focus from a closing drawer, which must not take the cursor from a revealed row.
  const wash = useRef<string | null>(null);
  const revealed = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (!reveal || revealed.current === reveal.at || !rows.some((r) => r.key === reveal.key)) return;
    revealed.current = reveal.at;
    wash.current = reveal.key;
    setWashed(reveal.key);
    moveTo(reveal.key, 'start');
  });
  useEffect(() => {
    if (washed === null) return;
    const clear = () => {
      wash.current = null;
      setWashed(null);
    };
    const events = ['keydown', 'pointerdown'] as const;
    for (const event of events) document.addEventListener(event, clear, true);
    return () => {
      for (const event of events) document.removeEventListener(event, clear, true);
    };
  }, [washed]);

  // When the side sheet closes, the focus returns to the row of the item it showed.
  const shown = useRef(selected);
  useEffect(() => {
    const left = shown.current;
    shown.current = selected;
    if (left && !selected && !wash.current && rows.some((r) => r.key === left)) moveTo(left);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of `selected` returns the focus
  }, [selected]);

  const toggle = (row: RoadmapRow, open: boolean) => {
    onToggle(row, open);
    moveTo(row.key);
  };
  const heads = useColumnHeads(
    box,
    [...COLUMNS.map(({ id }) => id as string), ...(progress ? ['progress'] : [])],
    (id) => id,
    undefined,
    onHideProgress
  );
  const view = toTableView(state);
  const head = ({ id, label, width, filters, glyph }: (typeof COLUMNS)[number]): TreeGridColumn => {
    const at = view.sort.findIndex((key) => key.id === id);
    const sorted = at < 0 ? null : { desc: view.sort[at]!.desc, rank: view.sort.length > 1 ? at + 1 : null };
    const filtered = filters && state.facets[id] !== undefined;
    return {
      label,
      width,
      glyph,
      menu: {
        id,
        name: headName(label, filtered, sorted),
        sorted,
        filtered,
        onOpenChange: onHeadMenuChange,
        entries: () => ({
          sort: { view, id, onView: (next) => onChange({ ...state, sort: next.sort }) },
          filter: filters ? { ...filter, state, id, onChange } : undefined
        })
      }
    };
  };
  const columns: TreeGridColumn[] = COLUMNS.map(head);
  if (progress) {
    columns.push(
      {
        label: 'Progress',
        width: 'bar',
        menu: { id: 'progress', name: headName('Progress', false, null), entries: () => ({ hide: { label: 'Hide progress', run: () => heads.hide('progress') } }) }
      },
      { label: 'Percent done', width: 'percent', hidden: true },
      { label: 'Done', width: 'count' }
    );
  }
  const onTreeKey = useTreeKeys({
    rows: rows.map((r) => ({ key: r.key, depth: r.depth, container: r.node.container && !r.note, open: r.open, row: r })),
    current,
    locked,
    moveTo,
    setOpen: (r, open) => toggle(r.row, open),
    escape: onEscape
  });
  const open = (row: RoadmapRow) => {
    setCursor(row.key);
    if (row.note) return;
    // Every item row opens its detail, a line or an epic too (beans-7883); a row that folds a set of rows folds.
    if (row.node.row) onOpenItem(row.node.row.id);
    else toggle(row, !row.open);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    onTreeKey(event);
    // On the row under an empty element Enter and Space press its first button.
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const key = (event.target as HTMLElement).dataset.key;
    const note = rows.find((row) => row.note && row.key === key);
    const [first] = (note && noteActions?.(note)) ?? [];
    if (first && !first.disabled) {
      event.preventDefault();
      first.run();
    }
  };

  return (
    <TreeGrid ref={box} label="Roadmap" columns={columns} onKeyDown={onKeyDown}>
      {rows.map((row) => {
        const n = row.node;
        const common = {
          level: row.depth,
          position: row.note ? undefined : { inset: row.pos, size: row.size },
          tabbable: row.key === current,
          guides: { start: row.sectionStart, through: row.through, ends: row.ends },
          rowRef: rowRef(row.key)
        };
        if (row.note) {
          const actions = noteActions?.(row) ?? [];
          return (
            <GridRow key={row.key} {...common} tone="faint" wrap onOpen={() => open(row)} data-key={row.key} data-testid="roadmap-note">
              <GridCell width="glyph" />
              <GridCellGroup>
                <GridCell width="chips">
                  <Text variant="description">{noteText(row.note, n.row ? figures?.get(n.row.id) : undefined, n.hidesKids)}</Text>
                </GridCell>
                {actions.length > 0 && (
                  <GridCell width="chips" ownsClicks>
                    <Stack direction="row" gap={3} align="center">
                      {actions.map(({ label, run, disabled }) => (
                        <Button key={label} appearance="link" tabIndex={row.key === current ? 0 : -1} disabled={!!disabled} title={disabled} onFocus={() => setCursor(row.key)} onClick={run}>
                          {label}
                        </Button>
                      ))}
                    </Stack>
                  </GridCell>
                )}
              </GridCellGroup>
            </GridRow>
          );
        }
        const done = isDone(n, workflow);
        if (n.row) {
          // With Progress off the numbers only say why a row is empty.
          const figure = n.container && progress ? figures?.get(n.key) : undefined;
          const chips = figure && figure.total > 0 && figure.completed === figure.total && !done ? ['all done'] : [];
          return (
            <ItemRow
              key={row.key}
              {...common}
              row={n.row}
              progress={figure}
              showProgress={progress}
              chips={chips}
              expanded={row.open}
              onToggle={n.container ? () => toggle(row, !row.open) : undefined}
              current={n.row.id === selected || row.key === washed}
              found={row.key === washed}
              actions={menu?.(row)}
              quietMenu
              context={row.context}
              section={row.depth === 0}
              onOpen={() => open(row)}
            />
          );
        }
        const glyph = n.kind === 'run' ? Rows3 : n.kind === 'leaves' ? workflow.type(n.type ?? '').glyph : n.status === null ? Inbox : n.status === workflow.statuses.find((s) => s.archive)?.name ? Archive : ArchiveX;
        return (
          <GridRow
            key={row.key}
            {...common}
            expanded={row.open}
            onToggle={() => toggle(row, !row.open)}
            toggleLabel={`${row.open ? 'Collapse' : 'Expand'} ${n.title}`}
            tone={done ? 'dim' : 'muted'}
            section={row.depth === 0}
            onOpen={() => open(row)}
            data-key={row.key}
            data-testid="roadmap-group"
          >
            <GridCell width="glyph">
              <Icon glyph={glyph} dim={done} tone={n.kind === 'leaves' && colouredTypeIcons ? workflow.type(n.type ?? '').color : undefined} />
            </GridCell>
            <GridCell width="fill" title={n.title}>
              {n.kind === 'group' ? <GroupLabel count={n.kids.length}>{n.title}</GroupLabel> : n.title}
            </GridCell>
            <GridCell width="id" />
            <GridCell width="status" />
            <GridCell width="flag" />
            {progress && (
              <>
                <GridCell width="bar" />
                <GridCell width="percent" />
                <GridCell width="count" />
              </>
            )}
            <GridCell width="menu" />
          </GridRow>
        );
      })}
    </TreeGrid>
  );
}
