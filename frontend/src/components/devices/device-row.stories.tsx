import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { PHONE_DEVICE } from '@/testing/devices';
import { DeviceRow } from './device-row';

const meta = {
  title: 'Molecules/DeviceRow',
  component: DeviceRow,
  parameters: { layout: 'padded' },
  args: { name: PHONE_DEVICE.name, lastUsed: PHONE_DEVICE.lastUsed, connected: false, action: <Button appearance="outline">Remove</Button> }
} satisfies Meta<typeof DeviceRow>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A paired phone with its last use and Remove. */
export const Default: Story = {};

/** A device with an open page is used now. */
export const stateConnected: Story = {
  args: { connected: true, note: 'signed in with the access token', action: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Last used now · signed in with the access token/)).toBeVisible();
  }
};
