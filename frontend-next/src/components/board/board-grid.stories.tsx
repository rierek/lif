import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, fn, userEvent, waitFor, within, screen } from 'storybook/test';
import { buildBoard } from '@/lib/board';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import type { ConnectionState } from '@/lib/connection';
import { itemActions } from '@/lib/interactions';
import { startLiveStore } from '@/lib/live';
import type { Row } from '@/lib/live-store';
import { boardPlaces } from '@/lib/use-board-focus';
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
function Stateful({ rows, group, connection, hiddenColumns, ...props }: Omit<BoardGridProps, 'columns' | 'lanes' | 'menu' | 'expanded'> & { rows: readonly Row[]; group: string | null; connection: ConnectionState; hiddenColumns: readonly string[] }) {
  const workflow = useWorkflow();
  const board = useMemo(
    () => buildBoard(new Map(rows.map((row) => [row.id, row])), rows, workflow, { containers: false, hiddenColumns, group, lanes: [], filtering: false }, group ? progressById(rows) : null),
    [rows, workflow, group]
  );
  return <BoardGrid {...props} columns={board.columns} lanes={board.lanes} expanded={board.expanded} menu={(row) => itemActions(row.id, { open, edit: fn(), remove: fn(), connection })} />;
}

const meta = {
  title: 'Molecules/BoardGrid',
  component: BoardGrid,
  parameters: { layout: 'padded' },
  args: { columns: [], lanes: [], parentOf: (row: Row) => titles.get(row.parentId ?? ''), menu: () => [], openId: null, onOpen: fn(), onShowAll: fn(), onMoveColumn: fn(), onHideColumn: fn(), expanded: new Set<string>(), locked: false, onEscape: fn(() => false), movable: true, onMove: fn(), onSetStatus: fn() },
  // `parameters.rows`, `parameters.group` and `parameters.connection`: the sample rows of the Board, no groups and a live
  // connection by default.
  render: function Render({ columns: _c, lanes: _l, menu: _m, expanded: _e, ...args }, { parameters }) {
    return (
      <Stateful
        {...args}
        rows={(parameters.rows as Row[] | undefined) ?? boardRows}
        group={(parameters.group as string | undefined) ?? null}
        connection={(parameters.connection as ConnectionState | undefined) ?? 'live'}
        hiddenColumns={(parameters.hiddenColumns as string[] | undefined) ?? []}
      />
    );
  },
  beforeEach: () => {
    // "Show all" of an earlier story left a place to return to.
    boardPlaces.clear();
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

const archiveRun = fn();
/** A finished column takes all its cards to the archive at once. */
export const varArchiveAll: Story = {
  args: { archive: { off: () => undefined, busy: () => false, run: archiveRun } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'completed, 26 cards, column menu' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Archive all 26' }));
    await expect(archiveRun).toHaveBeenCalled();
    // The menu has gone, with the focus guards it brought.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/**
 * Two columns: each is at most 22rem wide. The heads are one tab stop with the arrows between them; the menu of the first column has
 * "Move left" off.
 */
export const varTwoColumns: Story = {
  parameters: { hiddenColumns: [boardStatus.progress, boardStatus.completed, boardStatus.scrapped] },
  play: async ({ canvasElement, args }) => {
    const heads = within(canvasElement).getAllByTestId('board-head');
    await expect(heads.map((head) => Math.round(head.getBoundingClientRect().width))).toEqual([352, 352]);
    const [draft, todo] = heads.map((head) => within(head).getByRole('button', { name: /, column menu$/ }));
    await expect([draft!.tabIndex, todo!.tabIndex]).toEqual([0, -1]);
    draft!.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(todo).toHaveFocus();
    await expect([draft!.tabIndex, todo!.tabIndex]).toEqual([-1, 0]);
    await userEvent.keyboard('{ArrowLeft}{ArrowDown}');
    await expect(await screen.findByRole('menuitem', { name: 'Move left' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move right' }));
    await expect(args.onMoveColumn).toHaveBeenCalledWith(boardStatus.draft, 1);
    await expect(within(canvasElement).getByText('draft is now column 2 of 2.')).toBeInTheDocument();
  }
};

/** A status the configuration lacks gets a dim column of its own behind the configured ones. */
export const stateStatusUnknown: Story = {
  parameters: { rows: [...boardRows, { ...boardRows[5]!, id: 'bd-x1', status: 'waiting', title: 'Wait for the print shop' }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTitle('This status is not configured.')).toHaveTextContent('waiting 1');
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
    await expect(document.activeElement).toHaveAccessibleName(/, in-progress, /);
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

const middle = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
};
/** Lifts the first todo card and holds it over the column `over`. */
const holdOver = async (canvasElement: HTMLElement, over: number) => {
  // The first todo list: on a board with lanes, that of the first lane that has one.
  const card = cardsIn(within(canvasElement).getAllByRole('list', { name: /^todo\b/ })[0]!)[0]!;
  const from = middle(card);
  // Across, at the height of the card: a cell may reach beyond what the board shows.
  const cell = within(canvasElement).getAllByTestId('board-cell')[over]!.getBoundingClientRect();
  const to = { clientX: cell.left + cell.width / 2, clientY: from.clientY };
  await userEvent.pointer([
    { keys: '[MouseLeft>]', target: card, coords: from },
    { target: card, coords: { clientX: from.clientX + 10, clientY: from.clientY + 10 } },
    { target: card, coords: to }
  ]);
  return card;
};

/** Ends the drag without a drop: a drag left open would hold the clicks of the next story. */
const letGo = async () => {
  await userEvent.keyboard('{Escape}');
  await userEvent.pointer({ keys: '[/MouseLeft]' });
};

/** A lifted card over a column that takes it: the column is framed, the text under the card names the effect. */
export const interactionDrag: Story = {
  play: async ({ canvasElement }) => {
    const card = await holdOver(canvasElement, 0);
    await waitFor(() => expect(within(canvasElement).getByTestId('board-hand')).toHaveTextContent('Set status to draft'));
    await expect(card).toHaveAttribute('data-lifted');
    await letGo();
  }
};

/** In lanes another lane refuses the card: its columns are dim. */
export const interactionDragRefused: Story = {
  parameters: { group: boardGroup.epic },
  play: async ({ canvasElement }) => {
    await holdOver(canvasElement, 0);
    await waitFor(() => expect(within(canvasElement).getAllByTestId('board-cell').some((cell) => cell.dataset.verdict === 'refused')).toBe(true));
    await letGo();
  }
};
