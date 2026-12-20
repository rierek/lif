import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { ConnectionIndicator } from './connection-indicator';

const meta = {
  title: 'Molecules/ConnectionIndicator',
  component: ConnectionIndicator,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof ConnectionIndicator>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The state of the live feed as text with a supporting dot; the hint in the tooltip. Without a live store it is stale. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    await expect(status).toHaveAttribute('data-state');
    await expect(status.title).not.toBe('');
  }
};
