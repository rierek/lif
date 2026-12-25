import { useLayoutEffect, useState } from 'react';
import { BoardCard } from '@/components/board/board-card';
import { Button } from '@/components/ui/button';
import { Stack } from '@/components/ui/stack';
import { Text } from '@/components/ui/text';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { shownRows, type BoardColumn, type BoardLane } from '@/lib/board';
import type { ItemAction } from '@/lib/interaction-core';
import type { Row } from '@/lib/live-store';

/** What the board draws, as a list here and as a grid in BoardGrid, and what a person does with it. */
export interface BoardListProps {
  /** The columns in their order, each with its count. */
  columns: readonly BoardColumn[];
  /** The lanes with one cell per column; a board without groups has one. */
  lanes: readonly BoardLane[];
  /** The title of the parent of a card, when the board knows it. */
  parentOf: (row: Row) => string | undefined;
  /** The entries of the menu of a card. */
  menu: (row: Row) => readonly ItemAction[];
  /** The item open in the drawer. */
  openId: string | null;
  /** A press on a card. */
  onOpen: (id: string) => void;
  /** "Show all in the list" of a capped column. */
  onShowAll: (status: string) => void;
}

/**
 * The Board on a phone: one status at a time. A strip of all statuses with their counts picks one, at first the first with a
 * card; its cards stand below in full width. The page scrolls; nothing is dragged.
 */
export function BoardList({ columns, lanes, parentOf, menu, openId, onOpen, onShowAll }: BoardListProps) {
  const [picked, setPicked] = useState(() => columns.find((column) => column.count > 0)?.status.name);
  // A column that went away (hidden in another tab of the settings) gives way to the first one.
  const at = Math.max(0, columns.findIndex((column) => column.status.name === picked));
  const status = columns[at]?.status.name;
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    strip?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [strip, status]);
  return (
    <Stack gap={3} data-board="">
      <div ref={setStrip} className="max-w-full overflow-x-auto py-1 [scrollbar-width:none]">
        <ToggleGroup
          label="Status"
          options={columns.map((column) => ({ value: column.status.name, label: `${column.status.name} ${column.count}` }))}
          value={status ? [status] : []}
          onValueChange={([name]) => setPicked(name)}
        />
      </div>
      {lanes.map((lane) => {
        const cell = lane.cells[at]!;
        const rows = shownRows(cell);
        const total = cell.rows.length;
        return (
          total > 0 && (
            <Stack key={lane.key} gap={2}>
              {/* A long column: what is off the screen is not laid out or painted. */}
              <ul
                aria-label={`${status}, ${total} ${total === 1 ? 'card' : 'cards'}`}
                className="flex flex-col gap-2 *:[contain-intrinsic-size:auto_5rem] *:[content-visibility:auto]"
              >
                {rows.map((row, i) => (
                  <BoardCard
                    key={row.id}
                    row={row}
                    parent={parentOf(row)}
                    open={row.id === openId}
                    tabbable
                    actions={menu(row)}
                    onOpen={onOpen}
                    index={i}
                    of={rows.length}
                  />
                ))}
              </ul>
              {rows.length < total && (
                <Stack align="start" gap={1}>
                  <Text variant="meta">
                    {rows.length} of {total}, newest first
                  </Text>
                  <Button appearance="link" onClick={() => onShowAll(status!)}>
                    Show all in the list
                  </Button>
                </Stack>
              )}
            </Stack>
          )
        );
      })}
    </Stack>
  );
}
