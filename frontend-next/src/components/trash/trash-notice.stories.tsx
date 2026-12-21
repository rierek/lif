import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { connection } from '@/lib/client';
import { items } from '@/testing/items';
import { TrashNotice } from './trash-notice';

const gone = items.find((row) => row.id === 'demo-t012')!;
const LAZY = { timeout: 10000 };

const meta = {
  title: 'Organisms/TrashNotice',
  component: TrashNotice,
  parameters: { layout: 'padded' },
  args: { item: { id: gone.id, title: gone.title }, onClose: fn() },
  // The fake server has no socket: a write needs a live connection, as the page has once its feed has answered.
  beforeEach: () => {
    connection.frame(true);
    return () => connection.lost();
  }
} satisfies Meta<typeof TrashNotice>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The message says what moved into the trash and offers Undo. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(`Moved “${gone.title}” to the trash.`);
    await expect(canvas.getByRole('button', { name: 'Undo' })).toBeVisible();
  }
};

/** Undo restores the item through the server and the message then says so, without Undo. */
export const interactionUndo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(canvas.getByRole('status')).toHaveTextContent(`Restored “${gone.title}”.`), LAZY);
    await expect(canvas.queryByRole('button', { name: 'Undo' })).toBeNull();
  }
};
