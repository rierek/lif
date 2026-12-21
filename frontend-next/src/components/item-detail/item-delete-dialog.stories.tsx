import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { connection } from '@/lib/client';
import { items } from '@/testing/items';
import { ItemDeleteDialog } from './item-delete-dialog';

const gone = items.find((row) => row.id === 'demo-f004')!;
// The dialog asks the fake server (src/testing/fake-client.ts), which answers from the sample rows.
const LAZY = { timeout: 10000 };

const meta = {
  title: 'Organisms/ItemDeleteDialog',
  component: ItemDeleteDialog,
  parameters: { layout: 'padded' },
  args: { id: gone.id, onClose: fn(), onDeleted: fn() },
  // The fake server has no socket: a write needs a live connection, as the page has once its feed has answered.
  beforeEach: () => {
    connection.frame(true);
    return () => connection.lost();
  }
} satisfies Meta<typeof ItemDeleteDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The dialog names the item, the items that link to it and its attachments, says they go to the trash and offers Cancel (focused first) and Move to trash. */
export const Default: Story = {
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Delete item' }, LAZY);
    await expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Move to trash' })).toBeEnabled(), LAZY);
    await expect(within(dialog).getByTestId('delete-item')).toHaveTextContent(gone.title);
    await expect(within(dialog).getByRole('list', { name: 'Items that link to it' }).querySelectorAll('li')).toHaveLength(3);
    await expect(within(dialog).getByRole('list', { name: 'Attachments' })).toHaveTextContent('drawer-layout.png');
    await expect(dialog).toHaveAccessibleDescription('The item and its attachments move to the trash; you can restore them there.');
    await expect(within(dialog).queryByRole('button', { name: /Archive/ })).toBeNull();
  }
};

/** Move to trash sends the delete with the etag the dialog read and tells the host which item went. */
export const interactionDelete: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Delete item' }, LAZY);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Move to trash' })).toBeEnabled(), LAZY);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move to trash' }));
    await waitFor(() => expect(args.onDeleted).toHaveBeenCalledWith({ id: gone.id, title: gone.title }), LAZY);
  }
};

/** Cancel closes without a delete. */
export const interactionCancel: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Delete item' }, LAZY);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await expect(args.onClose).toHaveBeenCalled();
    await expect(args.onDeleted).not.toHaveBeenCalled();
  }
};
