// What the heads of the Board's columns share, grid and phone: the entries of their menu, and where the focus and the words go after it.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { archiveReason } from '@/components/board/archive-all';
import type { ColumnArchive } from '@/components/board/board-list';
import type { ColumnEntries } from '@/components/column-menu/column-menu-popup';
import type { BoardColumn } from '@/lib/board';
import type { Row } from '@/lib/live-store';

/** The name of the menu button of a column. */
export const columnName = (status: string, count: number) => `${status}, ${count} ${count === 1 ? 'card' : 'cards'}, column menu`;

interface Entries {
  columns: readonly BoardColumn[];
  at: number;
  move: (status: string, step: 1 | -1) => void;
  hide: (status: string) => void;
  onShowAll: (status: string) => void;
  /** "Archive all" as an entry: the cards of a finished column in all lanes. A phone has it as a button under the cards instead. */
  archive?: ColumnArchive;
  finished?: readonly Row[];
}

export function columnEntries({ columns, at, move, hide, onShowAll, archive, finished }: Entries): ColumnEntries {
  const { status, count } = columns[at]!;
  const name = status.name;
  const busy = !!finished && !!archive?.busy(finished);
  return {
    actions: [
      ...(count > 0 ? [{ label: 'Show all in the list', run: () => onShowAll(name) }] : []),
      ...(archive && finished
        ? [
            {
              label: busy ? 'Archiving…' : `Archive all ${finished.length}`,
              off: busy || archiveReason(finished.length, archive.off(finished)),
              run: (opener: HTMLElement | null) => archive.run(finished.map((row) => row.id), opener!)
            }
          ]
        : [])
    ],
    move: { left: at > 0 ? () => move(name, -1) : undefined, right: at < columns.length - 1 ? () => move(name, 1) : undefined },
    hide: { run: () => hide(name), off: columns.length < 2 ? 'The last column stays.' : undefined }
  };
}

/**
 * Move and hide from a column menu: after a move the focus is on the head of the moved column, in view, and the new place is said;
 * after a hide it is on the next head, else the one before. A head carries `data-column-head`.
 */
export function useColumnHeads(
  box: RefObject<HTMLElement | null>,
  columns: readonly BoardColumn[],
  onMove: (status: string, step: 1 | -1) => void,
  onHide: (status: string) => void
) {
  const [said, setSaid] = useState('');
  const next = useRef<string>(undefined);
  const names = columns.map((column) => column.status.name).join('\n');
  useEffect(() => {
    const name = next.current;
    if (name === undefined) return;
    next.current = undefined;
    // After the closed menu has given the focus back to its head.
    requestAnimationFrame(() => {
      const head = box.current?.querySelector<HTMLElement>(`[data-column-head="${CSS.escape(name)}"]`);
      head?.focus();
      head?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }, [names, box]);
  const at = (status: string) => columns.findIndex((column) => column.status.name === status);
  return {
    said,
    setSaid,
    move: (status: string, step: 1 | -1) => {
      next.current = status;
      setSaid(`${status} is now column ${at(status) + step + 1} of ${columns.length}.`);
      onMove(status, step);
    },
    /** Returns the column that takes the place. */
    hide: (status: string) => {
      const other = (columns[at(status) + 1] ?? columns[at(status) - 1])!.status.name;
      next.current = other;
      onHide(status);
      return other;
    }
  };
}
