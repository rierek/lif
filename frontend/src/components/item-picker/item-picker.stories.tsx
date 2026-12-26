import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { Provider } from 'urql';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemPicker } from './item-picker';

const meta = {
  title: 'Molecules/ItemPicker',
  component: ItemPicker,
  parameters: { layout: 'padded' },
  args: { filter: {}, label: 'Item', onPick: fn() },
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
} satisfies Meta<typeof ItemPicker>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Typing asks the server for the matching IDs; each option shows status, title, type and ID from the live store, and a pick gives the ID. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.type(within(canvasElement).getByRole('combobox', { name: 'Item' }), 'drawer');
    const options = await screen.findAllByRole('option', {}, { timeout: 10000 });
    await expect(options[0]).toHaveTextContent('demo-');
    await userEvent.click(options[0]!);
    await expect(args.onPick).toHaveBeenCalledWith(expect.stringMatching(/^demo-/));
  }
};
