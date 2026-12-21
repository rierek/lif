import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Toast } from './toast';

const meta = {
  title: 'Molecules/Toast',
  component: Toast,
  parameters: { layout: 'padded' },
  args: { message: 'Moved “Item drawer” to the trash.', onUndo: fn(), undoing: false, onDismiss: fn() }
} satisfies Meta<typeof Toast>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The message with Undo and Dismiss, in a live region; Undo and Dismiss call the host. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent('Moved “Item drawer” to the trash.');
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(args.onUndo).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole('button', { name: 'Dismiss' }));
    await expect(args.onDismiss).toHaveBeenCalledOnce();
  }
};

/** A message that offers no way back: only Dismiss. */
export const varMessageOnly: Story = {
  render: () => <Toast message="Restored “Item drawer”." onDismiss={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Dismiss' })).toBeVisible();
  }
};

/** Undo is on its way: its button is off, so a second press does nothing. */
export const stateUndoing: Story = {
  args: { undoing: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Undo' })).toBeDisabled();
  }
};
