import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { RemoveDeviceDialog } from './remove-device-dialog';

const meta = {
  title: 'Organisms/RemoveDeviceDialog',
  component: RemoveDeviceDialog,
  parameters: { layout: 'padded' },
  args: { name: "Ada's phone", onCancel: fn(), onRemove: fn() }
} satisfies Meta<typeof RemoveDeviceDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Asks before a phone is signed out; Cancel has the focus. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: "Remove Ada's phone?" });
    await expect(dialog).toHaveTextContent('It is signed out at once and must pair again.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await expect(args.onRemove).toHaveBeenCalledOnce();
  }
};
