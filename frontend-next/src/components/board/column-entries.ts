// What the heads of the Board's columns share, grid and phone: the name of their menu button and its entries.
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
