import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Provider } from 'urql';
import { client, connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ParentPicker } from './parent-picker';

const meta = {
  title: 'Molecules/ParentPicker',
  component: ParentPicker,
  parameters: { layout: 'padded' },
  args: { parentFor: { items: 'demo-t007' }, label: 'New parent', onPick: fn(), onCreate: fn() },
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
} satisfies Meta<typeof ParentPicker>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Opened, it says which types it shows and how many items it leaves out; a text that names no item can be created as the first eligible type. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole('combobox', { name: 'New parent' });
    await userEvent.click(input);
    await waitFor(() => expect(canvas.getByTestId('picker-scope')).toHaveTextContent(/^Shows: .+Not shown: \d+ items that cannot hold this item/), { timeout: 10000 });
    await expect(input).toHaveAccessibleDescription(/Shows: /);
    await userEvent.type(input, 'Brand new');
    await userEvent.click(await screen.findByRole('option', { name: /Create “Brand new” as/ }, { timeout: 10000 }));
    await expect(args.onCreate).toHaveBeenCalledWith('Brand new', expect.any(String));
  }
};
