import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { itemActions } from '@/lib/item-actions';
import { items } from '@/testing/items';
import { ItemMenu } from './item-menu';

const scope = fn();
const remove = fn();

const meta = {
  title: 'Molecules/ItemMenu',
  component: ItemMenu,
  parameters: { layout: 'padded' },
  args: { title: items[1].title, actions: itemActions(items[1].id, { scope, remove }), size: 'default' },
  argTypes: { size: { control: 'radio', options: ['default', 'small'] } }
} satisfies Meta<typeof ItemMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The kebab menu of an item: "Scope to this item", then Delete, the destructive entry, last. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    const entries = await screen.findAllByRole('menuitem');
    await expect(entries.map((e) => e.textContent)).toEqual(['Scope to this item', 'Delete']);
    await expect(entries[1]).toHaveAttribute('data-appearance', 'danger');
    await userEvent.click(entries[0]);
    await expect(scope).toHaveBeenCalledWith(items[1].id);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await expect(remove).toHaveBeenCalledWith(items[1].id);
  }
};
