import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { items } from '@/testing/items';
import { ItemMeta } from './item-meta';

const row = items.find((r) => r.id === 'demo-f004')!;

const meta = {
  title: 'Molecules/ItemMeta',
  component: ItemMeta,
  parameters: { layout: 'padded' },
  args: { id: row.id, row }
} satisfies Meta<typeof ItemMeta>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The id, a button that copies it, then status, type and priority. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId('item-meta');
    await expect(within(line).getByRole('button', { name: `Copy the id ${row.id}` })).toBeVisible();
    await expect(within(line).getByTestId('status')).toHaveTextContent(row.status);
  }
};

/** With the title as an `h2` above the line, where no header names the item (an archived item). */
export const varTitle: Story = {
  args: { title: row.title },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: row.title })).toBeVisible();
  }
};
