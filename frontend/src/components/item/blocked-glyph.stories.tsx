import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { BlockedGlyph } from './blocked-glyph';

const meta = {
  title: 'Molecules/BlockedGlyph',
  component: BlockedGlyph,
  parameters: { layout: 'padded' },
  args: { id: 'demo-t013', dim: false },
  // The blocked state comes from the fake server, which holds the sample rows.
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof BlockedGlyph>;
export default meta;

type Story = StoryObj<typeof meta>;

/** An item the server judges blocked: the glyph in the danger colour. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('img', { name: 'Blocked by “Expand the drawer to the full width of the page”' })).toBeInTheDocument();
  }
};

/** A free item: the cell stays empty. */
export const stateItemFree: Story = {
  args: { id: 'demo-m016' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('blocked')).toBeNull();
  }
};

/** Done or context rows: it recedes by colour, never by opacity. */
export const stateDim: Story = {
  args: { dim: true },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId('blocked')).toHaveClass('text-text-dim');
  }
};
