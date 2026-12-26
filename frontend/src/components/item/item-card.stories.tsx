import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemCard } from './item-card';

const row = (id: string) => items.find((entry) => entry.id === id)!;

const meta = {
  title: 'Molecules/ItemCard',
  component: ItemCard,
  parameters: { layout: 'padded' },
  args: { item: row('demo-t013') },
  // The blocked state of `outside` comes from the fake server.
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof ItemCard>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Type, ID and status, then the title. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector('[data-card="demo-t013"]')!;
    await expect(card).toHaveTextContent('demo-t013');
    await expect(card).toHaveClass('border-border-strong');
    await userEvent.hover(card);
  }
};

/** A title longer than two lines ends with an ellipsis; its tooltip holds it whole. */
export const stateLongTitle: Story = {
  args: { item: row('demo-t015') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTitle(/^Collect every user-visible change/)).toBeVisible();
  }
};

/** Children under it, and blocked by something no card beside it explains. */
export const stateChildrenAndBlocked: Story = {
  args: { childCount: 3, outside: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('img', { name: /^Blocked/ })).toBeInTheDocument();
    await expect(canvas.getByText('3')).toBeVisible();
  }
};

/** Open in the drawer. */
export const stateOpen: Story = {
  args: { open: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-card]')).toHaveClass('border-text-dim', 'bg-inset');
  }
};

/** On the critical path: width and colour. */
export const stateCritical: Story = {
  args: { critical: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-card]')).toHaveClass('border-2', 'border-brand');
  }
};

/** Part of a loop of links; it wins over every other frame. */
export const stateLoop: Story = {
  args: { loop: true, critical: true, dim: true },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-card]')).toHaveClass('border-status-danger');
  }
};

/** While a dependency is drawn: a link to it would close a loop. It recedes and carries the blocked mark, so it does not read as done. */
export const stateWouldLoop: Story = {
  args: { wouldLoop: true, filtered: true },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByTestId('would-loop')).toBeVisible();
    await expect(canvasElement.querySelector('[data-card]')).toHaveClass('text-text-dim');
  }
};

/** Done, or not matched by the filter: it recedes by colour, never by opacity. */
export const stateDim: Story = {
  args: { dim: true, item: row('demo-t006') },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-card]')).toHaveClass('text-text-dim', 'border-border');
  }
};
