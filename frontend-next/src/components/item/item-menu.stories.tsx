import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { itemActions } from '@/lib/interactions';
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
    // The host gets the menu button, to give the focus back to it when its dialog is cancelled.
    await expect(remove).toHaveBeenCalledWith(items[1].id, within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
  }
};

/** Delete is off while the connection forbids writes; the reason shows under its label and describes it. Scope stays on. */
export const stateWritesOff: Story = {
  args: { actions: itemActions(items[1].id, { scope, remove, connection: 'stale' }) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    const entries = await screen.findAllByRole('menuitem');
    await expect(entries[0]).not.toHaveAttribute('aria-disabled', 'true');
    await expect(entries[1]).toHaveAttribute('aria-disabled', 'true');
    await expect(entries[1]).toHaveAccessibleName('Delete');
    await expect(entries[1]).toHaveAccessibleDescription('The list may be out of date. Changes are paused.');
    await expect(entries[1]).toHaveTextContent('The list may be out of date. Changes are paused.');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
