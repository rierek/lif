import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { EmptyTrashDialog } from './empty-trash-dialog';

const meta = {
  title: 'Organisms/EmptyTrashDialog',
  component: EmptyTrashDialog,
  parameters: { layout: 'padded' },
  args: { count: 3, onConfirm: fn() }
} satisfies Meta<typeof EmptyTrashDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The button opens a confirmation that names the number of items and says it cannot be undone; Empty trash in it calls the host once. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Empty trash' }));
    const dialog = await screen.findByRole('dialog', { name: 'Empty the trash?' });
    await expect(dialog).toHaveTextContent('3 items');
    await expect(dialog).toHaveTextContent('It cannot be undone.');
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Empty trash' }));
    await expect(args.onConfirm).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  }
};

/** An empty trash has nothing to empty: the button is off. */
export const stateNothingToEmpty: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Empty trash' })).toBeDisabled();
  }
};

/** Cancel closes the dialog and calls nothing. */
export const interactionCancel: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Empty trash' }));
    const dialog = await screen.findByRole('dialog', { name: 'Empty the trash?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await expect(args.onConfirm).not.toHaveBeenCalled();
  }
};
