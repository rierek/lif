import { Archive, ArchiveX, Inbox, Rows3 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ItemRow } from '@/components/item/item-row';
import { GridCell, GridRow } from '@/components/ui/grid-row';
import { GroupLabel } from '@/components/ui/group-label';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { TreeGrid, type TreeGridColumn } from '@/components/ui/tree-grid';
import { isDone, type RoadmapRow } from '@/lib/roadmap';
import { useColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { useTreeKeys } from '@/lib/use-tree-keys';
import { useWorkflow } from '@/lib/workflow';

const COLUMNS: readonly TreeGridColumn[] = [
  { label: 'Title', width: 'fill' },
  { label: 'Id', width: 'id' },
  { label: 'Status', width: 'status' },
  { label: 'Blocked', width: 'flag' }
];
const PROGRESS_COLUMNS: readonly TreeGridColumn[] = [
  { label: 'Progress', width: 'bar' },
  { label: 'Percent done', width: 'percent', hidden: true },
  { label: 'Done', width: 'count' }
];

type ItemRoadmapProps = {
  /** The rows as `src/lib/roadmap.ts` flattens them. */
  rows: readonly RoadmapRow[];
  /** The progress columns (bar, percentage, done of all) show. */
  progress: boolean;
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
  /** `?` from anywhere on the page. */
  onHelp: () => void;
};

/**
 * The roadmap: open release lines, then Unscheduled and the closed lines, each with its work as a tree of rows in aligned
 * columns (TreeGrid). One row holds the cursor and is the tab stop; the keys of `use-tree-keys.ts` move and fold it, Enter or a
 * click opens a leaf or folds a container.
 */
export function ItemRoadmap({ rows, progress, selected, locked, onToggle, onOpenItem, onEscape, onHelp }: ItemRoadmapProps) {
  const workflow = useWorkflow();
  const colouredTypeIcons = useColouredTypeIcons();
  const [cursor, setCursor] = useState<string | null>(null);
  const current = cursor !== null && rows.some((r) => r.key === cursor) ? cursor : (rows[0]?.key ?? null);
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
  // After a move the row exists with its final height: focus it and bring it into view.
  useLayoutEffect(() => {
    const block = want.current;
    const element = current ? elements.current.get(current) : undefined;
    if (!block || !element) return;
    want.current = null;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block });
  });

  // When the side sheet closes, the focus returns to the row of the item it showed.
  const shown = useRef(selected);
  useEffect(() => {
    const left = shown.current;
    shown.current = selected;
    if (left && !selected && rows.some((r) => r.key === left)) moveTo(left);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of `selected` returns the focus
  }, [selected]);

  const toggle = (row: RoadmapRow, open: boolean) => {
    onToggle(row, open);
    moveTo(row.key);
  };
  const onKeyDown = useTreeKeys({
    rows: rows.map((r) => ({ key: r.key, depth: r.depth, container: r.node.container && !r.note, open: r.open, row: r })),
    current,
    locked,
    moveTo,
    setOpen: (r, open) => toggle(r.row, open),
    escape: onEscape,
    help: onHelp
  });
  const open = (row: RoadmapRow) => {
    setCursor(row.key);
    if (row.note) return;
    // Every item row opens its detail, a line or an epic too (beans-7883); a row that folds a set of rows folds.
    if (row.node.row) onOpenItem(row.node.row.id);
    else toggle(row, !row.open);
  };

  return (
    <TreeGrid label="Roadmap" columns={progress ? [...COLUMNS, ...PROGRESS_COLUMNS] : COLUMNS} onKeyDown={onKeyDown}>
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
          return (
            <GridRow key={row.key} {...common} tone="faint" onOpen={() => open(row)} data-key={row.key} data-testid="roadmap-note">
              <GridCell width="glyph" />
              <GridCell width="fill">
                <Text variant="description">{row.note === 'empty' ? 'No items yet' : 'Everything here is done'}</Text>
              </GridCell>
              {row.note === 'empty' && n.row && (
                <GridCell width="chips">
                  <Text variant="code">lif create --parent {n.row.id}</Text>
                </GridCell>
              )}
            </GridRow>
          );
        }
        const done = isDone(n, workflow);
        if (n.row) {
          const chips = n.isEmpty ? [] : n.kids.length && n.total > 0 && n.done === n.total && !done ? ['all done'] : [];
          return (
            <ItemRow
              key={row.key}
              {...common}
              row={n.row}
              progress={n.container ? { done: n.done, total: n.total } : undefined}
              showProgress={progress}
              empty={n.isEmpty}
              chips={chips}
              expanded={row.open}
              onToggle={n.container ? () => toggle(row, !row.open) : undefined}
              current={n.row.id === selected}
              context={row.context}
              section={row.depth === 0}
              onOpen={() => open(row)}
            />
          );
        }
        const glyph = n.kind === 'run' ? Rows3 : n.kind === 'leaves' ? workflow.type(n.type ?? '').glyph : n.status === null ? Inbox : n.status === workflow.statuses.find((s) => s.archive)?.name ? Archive : ArchiveX;
        const percent = n.total ? Math.round((n.done / n.total) * 100) : 0;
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
                <GridCell width="bar">{n.total > 0 && <ProgressBar done={n.done} total={n.total} label="Work done" dim={done} />}</GridCell>
                <GridCell width="percent">{n.total > 0 && `${percent}%`}</GridCell>
                <GridCell width="count" title={n.total > 0 ? `${n.done} of ${n.total} items done` : undefined}>
                  {n.total > 0 && `${n.done}/${n.total}`}
                </GridCell>
              </>
            )}
            <GridCell width="menu" />
          </GridRow>
        );
      })}
    </TreeGrid>
  );
}
