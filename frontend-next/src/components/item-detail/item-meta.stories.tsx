import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { items } from '@/testing/items';
import { ItemMeta } from './item-meta';

const row = items.find((r) => r.id === 'demo-b008')!;

const meta = {
  title: 'Molecules/ItemMeta',
  component: ItemMeta,
  parameters: { layout: 'padded' },
  args: { id: row.id, row }
} satisfies Meta<typeof ItemMeta>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The line above the title: the type, the priority salient in its colour, and at the right the ID with its copy button. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId('item-meta');
    await expect(within(line).getByRole('button', { name: `Copy the id ${row.id}` })).toBeVisible();
    await expect(within(line).getByRole('img', { name: row.type })).toBeVisible();
    await expect(within(line).getByTestId('priority')).toHaveTextContent(row.priority);
  }
};

/** The whole head where no header names the item (an archived item): the line, the title as an `h2`, the tags. */
export const varTitle: Story = {
  args: { title: row.title },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: row.title })).toBeVisible();
    await expect(within(canvasElement).getByRole('list', { name: 'Tags' })).toBeVisible();
  }
};
