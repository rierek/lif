import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { DESK_DEVICE, DEVICES, PHONE_DEVICE } from '@/testing/devices';
import { DevicePanel } from './device-panel';

const meta = {
  title: 'Organisms/DevicePanel',
  component: DevicePanel,
  parameters: { layout: 'padded' },
  args: { state: { status: 'ready', list: DEVICES }, onReload: fn(), onPair: fn(), onRemove: fn(), onSignOut: fn(), onRetry: fn() }
} satisfies Meta<typeof DevicePanel>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The computer that signed in with the token and the phones, each with Remove. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: "Remove Ada's phone" }));
    await expect(args.onRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 'b2' }));
    await expect(canvas.queryByRole('button', { name: 'Remove Studio computer' })).toBeNull();
    await expect(canvas.getByText('A paired phone stays signed in for 30 days after its last use.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Pair a phone' }));
    await expect(args.onPair).toHaveBeenCalledOnce();
  }
};

/** Only this computer: no phone is paired yet. */
export const stateOnlyThisComputer: Story = {
  args: { state: { status: 'ready', list: { ...DEVICES, devices: [DESK_DEVICE] } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('No phone is paired yet.')).toBeVisible();
    await expect(canvas.getAllByRole('button', { name: 'Pair a phone' })).toHaveLength(1);
  }
};

/** A second sign-in with the access token is no paired phone, and the page does not claim that none is there. */
export const stateSecondSignIn: Story = {
  args: { state: { status: 'ready', list: { ...DEVICES, devices: [DESK_DEVICE, { ...PHONE_DEVICE, id: 'd4', name: DESK_DEVICE.name, manager: true }, { ...PHONE_DEVICE, name: DESK_DEVICE.name }] } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('No phone is paired yet.')).toBeNull();
    await expect(canvas.getByRole('button', { name: 'Pair a phone' })).toBeVisible();
    // Three rows of one name: each says how it signed in.
    await expect(canvas.getAllByText(/signed in with the access token/)).toHaveLength(2);
    await expect(canvas.getByText(/paired with a code/)).toBeVisible();
  }
};

/** A server without a token. */
export const stateOpenServer: Story = {
  args: { state: { status: 'ready', list: { access: 'open', canManage: false, persistent: false, devices: [] } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This server answers only on this computer/)).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'Remote access' })).toHaveAttribute('href', 'https://rierek.github.io/lif/reference/remote-access/');
    await expect(canvas.queryByRole('button')).toBeNull();
  }
};

/** A paired phone sees its own row and can sign out. */
export const statePairedDevice: Story = {
  args: { state: { status: 'ready', list: { ...DEVICES, canManage: false, devices: [{ ...PHONE_DEVICE, current: true }] } } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Devices are managed on the computer that signed in with the access token.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Sign out' }));
    await expect(args.onSignOut).toHaveBeenCalledOnce();
    await expect(canvas.queryByRole('button', { name: 'Pair a phone' })).toBeNull();
  }
};

/** A server that keeps no devices across a restart; true also when the home folder is not writable. */
export const stateNotKept: Story = {
  args: { state: { status: 'ready', list: { ...DEVICES, persistent: false } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('Paired phones must pair again after each restart of the server.')).toBeVisible();
    await expect(canvas.queryByText(/--token-file/)).toBeNull();
    await expect(canvas.getByRole('link', { name: 'Remote access' })).toBeVisible();
  }
};

/** The list could not be loaded. */
export const stateLoadFailed: Story = {
  args: { state: { status: 'failed' } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent('The devices could not be loaded.');
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onReload).toHaveBeenCalledOnce();
  }
};

/** Removing failed: the device stays in the list. */
export const stateRemoveFailed: Story = {
  args: { refused: PHONE_DEVICE },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent("Ada's phone was not removed.");
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalledWith(PHONE_DEVICE);
  }
};

/** A phone: each row wraps. */
export const stateOnPhone: Story = {
  globals: { viewport: { value: 'phone' } }
};
