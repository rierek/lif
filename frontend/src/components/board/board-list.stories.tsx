import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { buildBoard } from '@/lib/board';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { itemActions } from '@/lib/interactions';
import { startLiveStore } from '@/lib/live';
import type { Row } from '@/lib/live-store';
import { useWorkflow } from '@/lib/workflow';
import { boardGroup, boardRows, boardStatus } from '@/testing/board';
import { reset } from '@/testing/fake-client';
import { BoardList, type BoardListProps } from './board-list';

const titles = new Map(boardRows.map((row) => [row.id, row.title]));

/** The list on the sample rows, with the columns the board computes. */
function Stateful({ group, ...props }: Omit<BoardListProps, 'columns' | 'lanes' | 'menu'> & { group: string | null }) {
  const workflow = useWorkflow();
  const board = useMemo(
    () => buildBoard(new Map(boardRows.map((row) => [row.id, row])), boardRows, workflow, { containers: false, hiddenColumns: [], group, lanes: [], filtering: false }),
    [workflow, group]
  );
  return <BoardList {...props} columns={board.columns} lanes={board.lanes} menu={(row) => itemActions(row.id, { open: fn(), edit: fn(), remove: fn() })} />;
}

const meta = {
  title: 'Molecules/BoardList',
  component: BoardList,
  parameters: { layout: 'padded' },
  globals: { viewport: { value: 'phone' } },
  args: { columns: [], lanes: [], parentOf: (row: Row) => titles.get(row.parentId ?? ''), menu: () => [], openId: null, onOpen: fn(), onShowAll: fn(), onMoveColumn: fn(), onHideColumn: fn() },
  // `parameters.group`: "Group by"; none by default.
  render: function Render({ columns: _c, lanes: _l, menu: _m, ...args }, { parameters }) {
    return <Stateful {...args} group={(parameters.group as string | undefined) ?? null} />;
  },
  beforeEach: () => {
    reset(boardRows);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof BoardList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The strip starts at the first status with a card; its cards stand below in full width. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const strip = within(canvas.getByRole('group', { name: 'Status' }));
    await expect(strip.getByRole('button', { pressed: true })).toHaveTextContent(boardStatus.progress);
    await expect(canvas.getByRole('list', { name: new RegExp(`^${boardStatus.progress}, `) })).toBeInTheDocument();
  }
};

/** Grouped: one section per lane that has cards of the picked status. */
export const varLanes: Story = {
  parameters: { group: boardGroup.epic },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: /^Board view/ })).toBeInTheDocument();
    await expect(canvas.getByRole('list', { name: new RegExp(`^${boardStatus.progress} in “Board view”, `) })).toBeInTheDocument();
  }
};

/** Another status shows its cards; a finished one its newest 20 and the way to the rest. */
export const interactionPick: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: `${boardStatus.completed} 26` }));
    // 20 of the 26 are the list; only those in view are drawn.
    await expect(within(canvas.getByRole('list', { name: `${boardStatus.completed}, 26 cards` })).getAllByRole('listitem')[0]!).toHaveAttribute('aria-setsize', '20');
    await expect(canvas.getByText('20 of 26, newest first')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Show all in the list' }));
    await expect(args.onShowAll).toHaveBeenCalledWith(boardStatus.completed);
  }
};
