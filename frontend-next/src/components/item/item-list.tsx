import { Fragment, type ComponentProps } from 'react';
import { Badge } from '@/components/ui/badge';
import { GridCell, GridRow } from '@/components/ui/grid-row';
import { TreeGrid } from '@/components/ui/tree-grid';
import { ItemRow, type RowChip } from './item-row';
import { StatusLabel } from './status-label';

/** What an item waits for, shown as a row of its own below it, in full; the row opens the blocker. */
export interface ItemCause {
  /** The blocker the line names. */
  id: string;
  /** Its title; an ID that stands for itself when the store does not hold it. */
  title: string;
  /** Its status; none when the store does not hold it. */
  status?: string;
  /** The titles of further blockers, behind "+N". */
  more: readonly string[];
  /** Blocked items below the waiting one. */
  below: number;
}

const causeLine = ({ title, below }: ItemCause) => `waits for “${title}”${below > 0 ? `, holds back ${below} ${below === 1 ? 'item' : 'items'} below it` : ''}`;

/** One row of an ItemList: the item and the small labels after its title ("from a parent"). */
export interface ItemListEntry {
  row: ComponentProps<typeof ItemRow>['row'];
  chips?: readonly RowChip[];
  /** A container's numbers (`useProgress`): the row then shows bar and "61/94". */
  progress?: ComponentProps<typeof ItemRow>['progress'];
  /** The item menu of the row (`itemActions`). */
  actions?: ComponentProps<typeof ItemRow>['actions'];
  cause?: ItemCause;
}

type ItemListProps = {
  /** The accessible name of the list ("Children", "Blocked by"). */
  label: string;
  /** The item whose list this is (`data-of`): a move asks whether it is on screen. */
  of?: string;
  /** The items, in order. */
  entries: readonly ItemListEntry[];
  /** The address of an item: each title is a link, so a click with a modifier or the middle button opens the item in a new tab. */
  href?: (id: string) => string;
  /** The open item: its row takes the current wash. */
  current?: string | null;
  /** Nothing of a row is cut away by its labels: they move below the title when they do not fit, and the row grows. */
  wrap?: boolean;
  /** The connection is lost and the entries are the last content: the rows recede. */
  stale?: boolean;
  /**
   * One tab stop: the key of the row that has it (the item ID, or `cause:<id>` for the cause row below that item); the other
   * rows are reached by the host's keys. Without it every row is a tab stop.
   */
  tabStop?: string;
  /** Called with the item ID when a row is clicked, or Enter or Space is pressed on it. */
  onOpen: (id: string) => void;
};

/**
 * Items as a stacked list of ItemRows (list mode: no level, no toggle): type, title, ID, status and the blocked glyph, the
 * cells of the item tables. It is a container: the ID gives way below 24rem, the status name below 48rem. The whole row opens the item.
 */
export function ItemList({ label, of, entries, href, current, wrap, stale, tabStop, onOpen }: ItemListProps) {
  const stop = (key: string) => (tabStop === undefined ? undefined : tabStop === key);
  return (
    <TreeGrid label={label} of={of}>
      {entries.map(({ row, chips, progress, actions, cause }) => (
        <Fragment key={row.id}>
          <ItemRow row={row} chips={chips} progress={progress} actions={actions} wrap={wrap} joined={cause !== undefined} href={href?.(row.id)} current={current === row.id} stale={stale} tabbable={stop(row.id)} onOpen={onOpen} />
          {cause && (
            <GridRow wrap tone={stale ? 'dim' : 'muted'} tabbable={stop(`cause:${row.id}`)} onOpen={() => onOpen(cause.id)} data-testid="cause-row" data-key={cause.id} data-cause={row.id}>
              <GridCell width="glyph" />
              {/* The row's name says which item waits. */}
              <GridCell width="wrap" spoken={row.title}>
                {causeLine(cause)}
              </GridCell>
              {cause.more.length > 0 && (
                <GridCell width="chips" title={cause.more.join(', ')}>
                  <Badge appearance="outline">+{cause.more.length}</Badge>
                </GridCell>
              )}
              <GridCell width="status">{cause.status && <StatusLabel status={cause.status} />}</GridCell>
              <GridCell width="flag" />
              {actions && <GridCell width="menu" />}
            </GridRow>
          )}
        </Fragment>
      ))}
    </TreeGrid>
  );
}
