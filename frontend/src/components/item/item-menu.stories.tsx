import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { ItemList } from '@/components/item/item-list';
import { listenForItemMenu } from '@/lib/menu-at';
import { itemActions } from '@/lib/interactions';
import { items } from '@/testing/items';
import { moveActions } from '@/lib/move-actions';
import { ItemMenu } from './item-menu';

const scope = fn();
const remove = fn();
const verbs = { place: fn(), unparent: fn(), moveToParent: fn() };
const moves = moveActions(items[1].id, { type: items[1].type, parentId: items[0].id }, { at: 1, of: 3 }, [], verbs);

const meta = {
  title: 'Molecules/ItemMenu',
  component: ItemMenu,
  parameters: { layout: 'padded' },
  args: { title: items[1].title, actions: itemActions(items[1].id, { title: items[1].title, scope, remove }), size: 'default' },
  argTypes: { size: { control: 'radio', options: ['default', 'small'] } }
} satisfies Meta<typeof ItemMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The kebab menu of an item: "Show only items in …", then Delete, the destructive entry, last. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    const entries = await screen.findAllByRole('menuitem');
    await expect(entries.map((e) => e.textContent)).toEqual([`Show only items in “${items[1].title}”`, 'Delete']);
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

/** On the row of a list, a right click opens the same menu at the pointer, under a head line that says which item it acts on. */
export const varAtAPoint: Story = {
  render: ({ title, actions }) => <ItemList label="Items" entries={[{ row: items[1], actions: typeof actions === 'function' ? actions() : actions }]} onOpen={fn()} key={title} />,
  play: async ({ canvasElement }) => {
    const stop = listenForItemMenu();
    const row = within(canvasElement).getByRole('row');
    const { left, top } = row.getBoundingClientRect();
    await fireEvent.contextMenu(row, { clientX: left + 40, clientY: top + 10 });
    const menu = await screen.findByRole('menu', { name: `“${items[1].title}”` });
    await expect(within(menu).getAllByRole('menuitem')).toHaveLength(2);
    stop();
  }
};

/** Delete is off while the connection forbids writes; the reason shows under its label and describes it. Scope stays on. */
export const stateWritesOff: Story = {
  args: { actions: itemActions(items[1].id, { title: items[1].title, scope, remove, connection: 'stale' }) },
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

/** "Move" holds the four places and "Out of its parent"; a place that would change nothing is off and says why. */
export const stateMove: Story = {
  args: { actions: itemActions(items[1].id, { move: moves }) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Move' }));
    const up = await screen.findByRole('menuitem', { name: 'One up' });
    await expect(up).toHaveAccessibleDescription('Already the first with this status.');
    await expect(screen.getByRole('menuitem', { name: 'One down' })).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Escape}{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** While nothing can be written, "Move" itself is off with the reason. */
export const stateMoveOff: Story = {
  args: { actions: itemActions(items[1].id, { move: moves, connection: 'stale' }) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: `Actions for ${items[1].title}` }));
    const move = await screen.findByRole('menuitem', { name: 'Move' });
    await expect(move).toHaveAttribute('aria-disabled', 'true');
    await expect(move).toHaveAccessibleDescription('The list may be out of date. Changes are paused.');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
