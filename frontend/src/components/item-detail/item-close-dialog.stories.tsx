import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemCloseDialog } from './item-close-dialog';

const LAZY = { timeout: 10000 };

const meta = {
  title: 'Organisms/ItemCloseDialog',
  component: ItemCloseDialog,
  parameters: { layout: 'padded' },
  args: { id: 'demo-t007', kind: 'complete', onClose: fn(), onDone: fn() },
  argTypes: { kind: { control: 'radio', options: ['complete', 'scrap'] } },
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(items);
    connection.frame(true);
    const stop = startLiveStore();
    return () => {
      stop();
      connection.lost();
    };
  }
} satisfies Meta<typeof ItemCloseDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Complete: an optional summary (added to the end of the description) and an optional commit; Complete is the filled button, Cancel has the focus. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Complete item' }, LAZY);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus());
    await expect(within(dialog).getByRole('textbox', { name: 'Summary' })).toHaveAccessibleDescription('Added to the end of the description.');
    await expect(within(dialog).getByRole('textbox', { name: 'Commit' })).toHaveAccessibleDescription('A git ref such as HEAD or a SHA.');
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Summary' }), 'All done.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Complete' }));
    await waitFor(() => expect(args.onDone).toHaveBeenCalled());
  }
};

/** Scrap: a reason is required; Scrap stays off while the trimmed reason is empty. */
export const varScrap: Story = {
  args: { kind: 'scrap' },
  play: async ({ args }) => {
    const dialog = await screen.findByRole('dialog', { name: 'Scrap item' }, LAZY);
    const scrap = within(dialog).getByRole('button', { name: 'Scrap' });
    await expect(scrap).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason' }), '   ');
    await expect(scrap).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Not needed.');
    await expect(scrap).toBeEnabled();
    await userEvent.click(scrap);
    await waitFor(() => expect(args.onDone).toHaveBeenCalled());
  }
};
