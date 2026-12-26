import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { BulkArchiveButton } from './bulk-archive-button';

const meta = {
  title: 'Molecules/BulkArchiveButton',
  component: BulkArchiveButton,
  parameters: { layout: 'padded' },
  args: { count: 3, total: 3, unarchive: false, disabled: null, onPick: fn() }
} satisfies Meta<typeof BulkArchiveButton>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Every checked item is finished: a press archives them, without a list and without a question. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Archive' }));
    await expect(args.onPick).toHaveBeenCalledOnce();
  }
};

/** Only some checked items are finished: the button says how many it takes. */
export const varSomeFinished: Story = {
  args: { total: 4 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Archive 3 of 4' })).toBeVisible();
  }
};

/** The way back, in the Archive view. */
export const varUnarchive: Story = {
  args: { unarchive: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Unarchive' })).toBeVisible();
  }
};

/** No checked item is finished: off with the reason. */
export const stateNoneFinished: Story = {
  args: { count: 0 },
  play: async ({ canvasElement, args }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Archive' });
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await expect(button).toHaveAttribute('title', 'Only finished items can be archived.');
    await userEvent.click(button);
    await expect(args.onPick).not.toHaveBeenCalled();
  }
};
