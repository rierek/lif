import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ConnectionIndicator } from './connection-indicator';

const meta = {
  title: 'Molecules/ConnectionIndicator',
  component: ConnectionIndicator,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof ConnectionIndicator>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The state of the live feed as text with a supporting dot; the hint in the tooltip. Without a live store it is stale, without rows: "Connecting…". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    await expect(status).toHaveAttribute('data-state');
    await expect(status.title).not.toBe('');
    await expect(status).toHaveTextContent('Connecting…');
  }
};

/** A lost connection with rows on screen: the text says what the app does, so a phone needs no tooltip. */
export const stateReconnecting: Story = {
  beforeEach: () => {
    reset(items);
    return startLiveStore();
  },
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    await waitFor(() => expect(status).toHaveTextContent('Live'));
    connection.lost();
    await waitFor(() => expect(status).toHaveTextContent('Reconnecting…'));
  }
};

