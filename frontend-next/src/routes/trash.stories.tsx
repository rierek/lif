import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { items } from '@/testing/items';

// The route loads lazily, with the write documents: the first story to show it waits for its chunk.
const LAZY = { timeout: 10000 };
const title = (id: string) => items.find((row) => row.id === id)!.title;

// The withApp decorator (.storybook/preview.tsx) renders the real route, router and stores from `parameters.app`; the fake server holds three deleted items.
const meta = {
  title: 'Pages/Trash',
  parameters: { app: { url: '/trash', rows: items } }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** The Trash page: its one sentence, Empty trash in the header and one line per deleted item. */
export const Default: Story = {
  play: async ({ canvas }) => {
    // One wait for the lazy route and the first answer; the rest is there by then.
    await expect(await canvas.findAllByTestId('trashed-item', undefined, LAZY)).toHaveLength(3);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Trash' })).toBeInTheDocument();
    await expect(canvas.getByText(/until you restore it or empty the trash/)).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Empty trash' })).toBeEnabled();
    await expect(canvas.getByRole('link', { name: 'Trash' })).toHaveAttribute('aria-current', 'page');
  }
};

/** Restore takes the item out of the list and the page says so. */
export const interactionRestore: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: `Restore ${title('demo-t012')}` }, LAZY));
    await waitFor(() => {
      expect(canvas.getByTestId('trash-result')).toHaveTextContent(`Restored ${title('demo-t012')}.`);
      expect(canvas.getAllByTestId('trashed-item')).toHaveLength(2);
    });
  }
};

/** Empty trash asks first, then removes what the list held for good and says how many. */
export const interactionEmptyTrash: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Empty trash' }, LAZY));
    const dialog = await screen.findByRole('dialog', { name: 'Empty the trash?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Empty trash' }));
    await waitFor(() => {
      expect(canvas.getByTestId('trash-result')).toHaveTextContent('Removed 3 items for good.');
      expect(canvas.getByText('The trash is empty.')).toBeVisible();
    });
    await expect(canvas.getByRole('button', { name: 'Empty trash' })).toBeDisabled();
  }
};
