import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { RemoveDeviceDialog } from './remove-device-dialog';

const meta = {
  title: 'Organisms/RemoveDeviceDialog',
  component: RemoveDeviceDialog,
  parameters: { layout: 'padded' },
  args: { device: { name: "Ada's phone", manager: false, current: false }, onCancel: fn(), onRemove: fn() }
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

/** A sign-in with the access token never paired: it signs in again. */
export const stateAccessToken: Story = {
  args: { device: { name: 'Studio laptop', manager: true, current: false } },
  play: async () => {
    await expect(await screen.findByRole('dialog', { name: 'Remove Studio laptop?' })).toHaveTextContent('It is signed out at once and must sign in again.');
  }
};

/** A paired phone signing itself out. */
export const stateSignOut: Story = {
  args: { device: { name: "Ada's phone", manager: false, current: true } },
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Sign out?' });
    await expect(dialog).toHaveTextContent('You need a new code from your computer to sign in again.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await expect(args.onRemove).toHaveBeenCalledOnce();
  }
};
