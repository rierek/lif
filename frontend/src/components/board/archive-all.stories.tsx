import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { boardStatus } from '@/testing/board';
import { ArchiveAll } from './archive-all';

const meta = {
  title: 'Molecules/ArchiveAll',
  component: ArchiveAll,
  parameters: { layout: 'padded' },
  args: { status: boardStatus.completed, count: 214, busy: false, onArchive: fn() }
} satisfies Meta<typeof ArchiveAll>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The button of a finished column: it names the number it takes, and asks nothing. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Archive all 214 completed cards' }));
    await expect(args.onArchive).toHaveBeenCalled();
  }
};

/** While the cards are on their way: they are held meanwhile, which is no reason to write under the button. */
export const stateBusy: Story = {
  args: { busy: true, say: true, off: 'Saving…' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('Saving…')).toBeNull();
    await expect(within(canvasElement).getByRole('button', { name: 'Archiving…' })).toHaveAttribute('aria-disabled', 'true');
  }
};

/** More than the server takes in one call: off with the reason. */
export const stateTooMany: Story = {
  args: { count: 5001 },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Archive all 5001 completed cards' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAttribute('title', 'At most 5,000 items at a time. Narrow the board with a filter.');
  }
};
