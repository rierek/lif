import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { boardStatus } from '@/testing/board';
import { BoardFoot } from './board-foot';

const meta = {
  title: 'Molecules/BoardFoot',
  component: BoardFoot,
  parameters: { layout: 'padded' },
  args: { cell: boardStatus.completed, shown: 20, total: 214, onShowAll: fn() }
} satisfies Meta<typeof BoardFoot>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A finished column that is cut: how many of its cards show, and the way to all of them in the List. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('20 of 214, newest first')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: 'Show all in the list' }));
    await expect(args.onShowAll).toHaveBeenCalled();
  }
};

/** A finished cell of a lane: the rest opens in place, and closes again. */
export const varLaneCell: Story = {
  args: { shown: 3, total: 9, open: false, onToggle: fn() },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /^6 more, /, expanded: false }));
    await expect(args.onToggle).toHaveBeenCalled();
  }
};

/** An opened cell of a lane. */
export const stateCellOpen: Story = {
  args: { shown: 9, total: 9, open: true, onToggle: fn() },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: /^Show fewer, /, expanded: true })).toBeInTheDocument();
  }
};
