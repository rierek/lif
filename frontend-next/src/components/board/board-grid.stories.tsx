import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { buildBoard } from '@/lib/board';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import type { ConnectionState } from '@/lib/connection';
import { itemActions } from '@/lib/interactions';
import { startLiveStore } from '@/lib/live';
import type { Row } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { boardGroup, boardRows, boardStatus } from '@/testing/board';
import { reset } from '@/testing/fake-client';
import { progressById } from '@/testing/progress';
import { BoardGrid, type BoardGridProps } from './board-grid';

const open = fn();
const titles = new Map(boardRows.map((row) => [row.id, row.title]));
/** 2,000 more cards in one column, copies of a task that waits. */
const waits = boardRows.find((row) => row.id === 'bd-t14')!;
const many: Row[] = [...boardRows, ...Array.from({ length: 2000 }, (_, i) => ({ ...waits, id: `bd-n${i}`, parentId: null, title: `Bulk card ${String(i).padStart(4, '0')}` }))];

/** The grid on the sample rows (`parameters.rows`) grouped by `parameters.group`, with the columns and lanes the board computes. */
function Stateful({ rows, group, connection, ...props }: Omit<BoardGridProps, 'columns' | 'lanes' | 'menu' | 'expanded'> & { rows: readonly Row[]; group: string | null; connection: ConnectionState }) {
  const workflow = useWorkflow();
  const board = useMemo(
    () => buildBoard(new Map(rows.map((row) => [row.id, row])), rows, workflow, { containers: false, hiddenColumns: [], group, lanes: [], filtering: false }, group ? progressById(rows) : null),
    [rows, workflow, group]
  );
  return <BoardGrid {...props} columns={board.columns} lanes={board.lanes} expanded={board.expanded} menu={(row) => itemActions(row.id, { open, edit: fn(), remove: fn(), connection })} />;
}

const meta = {
  title: 'Molecules/BoardGrid',
  component: BoardGrid,
  parameters: { layout: 'padded' },
  args: { columns: [], lanes: [], parentOf: (row: Row) => titles.get(row.parentId ?? ''), menu: () => [], openId: null, onOpen: fn(), onShowAll: fn(), expanded: new Set<string>(), locked: false, onEscape: fn(() => false) },
  // `parameters.rows`, `parameters.group` and `parameters.connection`: the sample rows of the Board, no groups and a live
  // connection by default.
  render: function Render({ columns: _c, lanes: _l, menu: _m, expanded: _e, ...args }, { parameters }) {
    return (
      <Stateful
        {...args}
        rows={(parameters.rows as Row[] | undefined) ?? boardRows}
        group={(parameters.group as string | undefined) ?? null}
        connection={(parameters.connection as ConnectionState | undefined) ?? 'live'}
      />
    );
  },
  beforeEach: () => {
    reset(boardRows);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof BoardGrid>;
export default meta;

type Story = StoryObj<typeof meta>;

const todo = (canvasElement: HTMLElement) => within(canvasElement).getByRole('list', { name: /^todo, / });
const cardsIn = (list: HTMLElement) => within(list).getAllByRole('listitem');

/** One column per status with its count; a finished column shows its newest 20 cards and the way to the rest. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('region', { name: 'Board' })).toBeInTheDocument();
    await expect(canvas.getByRole('list', { name: 'completed, 26 cards' })).toBeInTheDocument();
    await expect(canvas.getByText('20 of 26, newest first')).toBeInTheDocument();
  }
};

/** Lanes by epic: the epic with work under way is open, each head shows status, progress and the menu of the epic. */
export const varLanes: Story = {
  parameters: { group: boardGroup.epic },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: /^Board view, \d+ cards$/ })).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('button', { name: /^Release notes, \d+ cards$/ })).toHaveAttribute('aria-expanded', 'false');
    await expect(canvas.getByRole('button', { name: 'Actions for Board view' })).toBeInTheDocument();
    await expect(canvas.getByRole('progressbar', { name: /^Board view: \d+ of \d+ done$/ })).toBeInTheDocument();
  }
};

/** A status the configuration lacks gets a dim column of its own behind the configured ones. */
export const stateStatusUnknown: Story = {
  parameters: { rows: [...boardRows, { ...boardRows[5]!, id: 'bd-x1', status: 'waiting', title: 'Wait for the print shop' }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTitle('This status is not configured.')).toHaveTextContent('waiting1');
  }
};

/** The card of the item in the drawer is marked. */
export const stateCardOpen: Story = {
  args: { openId: 'bd-t13' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { current: true })).toHaveAccessibleName(/bd-t13/);
  }
};

/** While nothing can be written, the writing entries of the card menu are off with the reason; reading and keys work. */
export const stateWritesOff: Story = {
  parameters: { connection: 'stale' },
  play: async ({ canvasElement }) => {
    const [first] = within(canvasElement).getAllByRole('button', { name: /^Actions for / });
    await userEvent.click(first!);
    await expect(await within(document.body).findByRole('menuitem', { name: /Edit/ })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}');
  }
};

/** A column of 2,000 cards keeps its height and draws only the cards in view. */
export const stateColumnLarge: Story = {
  parameters: { rows: many },
  play: async ({ canvasElement }) => {
    const list = todo(canvasElement);
    const box = canvasElement.querySelector<HTMLElement>('[data-board]')!;
    await expect(cardsIn(list).length).toBeLessThan(40);
    await expect(within(canvasElement).getAllByRole('listitem').length).toBeLessThan(100);
    await expect(list.getBoundingClientRect().height).toBeGreaterThan(2000 * 80);
    box.scrollTop = box.scrollHeight;
    // The last card of the column, by its place in the set.
    await waitFor(() => expect(cardsIn(list).at(-1)).toHaveAttribute('aria-posinset', cardsIn(list)[0]!.getAttribute('aria-setsize')!));
    await expect(within(canvasElement).getAllByRole('listitem').length).toBeLessThan(100);
  }
};

/**
 * The board is one tab stop. Up and down walk the column, left and right go to the nearest column with cards, Home and End to the
 * ends of the column, also to a card that was not drawn; the card is then in view.
 */
export const interactionKeys: Story = {
  parameters: { rows: many },
  play: async ({ canvasElement }) => {
    const box = canvasElement.querySelector<HTMLElement>('[data-board]')!;
    await expect(box.querySelectorAll('[data-board-target][tabindex="0"]')).toHaveLength(1);
    const list = todo(canvasElement);
    const [first] = cardsIn(list);
    const title = (item: HTMLElement) => item.querySelector<HTMLElement>('[data-board-target]')!;
    title(first!).focus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(document.activeElement!.closest('li')).toHaveAttribute('aria-posinset', '2');
    await userEvent.keyboard('{End}');
    const last = document.activeElement!.closest('li')!;
    await expect(last).toHaveAttribute('aria-posinset', last.getAttribute('aria-setsize'));
    const inBox = () => last.getBoundingClientRect().bottom <= box.getBoundingClientRect().bottom + 1;
    await expect(inBox()).toBe(true);
    await userEvent.keyboard('{Home}');
    await expect(document.activeElement!.closest('li')).toHaveAttribute('aria-posinset', '1');
    await userEvent.keyboard('{ArrowRight}');
    await expect(document.activeElement).toHaveAccessibleName(/, draft, /);
    await userEvent.keyboard('{ArrowLeft}');
    await expect(document.activeElement).toHaveAccessibleName(/, todo, /);
  }
};

/** A lane head takes the keys: left and right fold and unfold, down goes into the lane. A finished cell opens with "N more". */
export const interactionLanes: Story = {
  parameters: { group: boardGroup.epic },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const head = canvas.getByRole('button', { name: /^Board view, / });
    head.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{ArrowRight}');
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Enter}');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Enter}{ArrowDown}');
    await expect(document.activeElement!.closest('li')).not.toBeNull();
    await userEvent.keyboard('{ArrowUp}');
    await expect(head).toHaveFocus();
    const done = canvas.getByRole('list', { name: new RegExp(`^${boardStatus.completed} in “Board view”, `) });
    const total = Number(done.getAttribute('aria-label')!.match(/(\d+) cards$/)![1]);
    await expect(cardsIn(done)).toHaveLength(3);
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(`^${total - 3} more, `) }));
    await expect(within(done).getAllByRole('listitem')[0]).toHaveAttribute('aria-setsize', String(total));
    await userEvent.click(canvas.getByRole('button', { name: /^Show fewer, / }));
    await expect(cardsIn(done)).toHaveLength(3);
  }
};

/** A capped column ends with the way to all of its items in the List. */
export const interactionShowAll: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Show all in the list' }));
    await expect(args.onShowAll).toHaveBeenCalledWith(boardStatus.completed);
  }
};
