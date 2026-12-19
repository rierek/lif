import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemTitle } from './item-title';

const sample = (id: string) => items.find((row) => row.id === id)!;

const meta = {
  title: 'Molecules/ItemTitle',
  component: ItemTitle,
  parameters: { layout: 'padded' },
  args: { id: 'demo-f004', title: sample('demo-f004').title },
  // The blocked mark comes from the fake server, which holds the sample rows.
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof ItemTitle>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The title in one line. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('title')).toHaveTextContent('Item drawer');
    await expect(within(canvasElement).queryByTestId('blocked')).toBeNull();
  }
};

/** An item the server judges blocked: a framed mark leads the title. */
export const stateBlocked: Story = {
  args: { id: 'demo-t013', title: sample('demo-t013').title },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId('blocked')).toHaveTextContent('blocked');
  }
};
