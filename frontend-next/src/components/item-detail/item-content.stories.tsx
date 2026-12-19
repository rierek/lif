import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, fn, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemContent } from './item-content';

const meta = {
  title: 'Organisms/ItemContent',
  component: ItemContent,
  parameters: { layout: 'padded' },
  args: { id: 'demo-f004', nav: { href: (id: string) => `#${id}`, open: fn(), scope: fn() } },
  // The content asks the fake server for the body; the side sheet frames it 28rem wide.
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof ItemContent>;
export default meta;

type Story = StoryObj<typeof meta>;

/** In the side sheet: one column, properties first, then the children, the empty relations and the description. */
export const Default: Story = {
  decorators: [
    (Story) => (
      <div className="w-[28rem]">
        <Story />
      </div>
    )
  ],
  play: async ({ canvasElement }) => {
    const details = within(await within(canvasElement).findByTestId('details'));
    await expect(await details.findAllByTestId('child')).toHaveLength(3);
    await expect(details.getByTestId('no-relations')).toHaveTextContent('Not blocking, not blocked.');
    await expect(details.getByRole('list', { name: 'Tags' })).toHaveTextContent('web');
  }
};

/** Expanded to a wide container: the properties and the file move to the side column. */
export const varWide: Story = {
  args: { id: 'demo-t007' },
  play: async ({ canvasElement }) => {
    const details = within(await within(canvasElement).findByTestId('details'));
    const blocking = (await details.findByRole('heading', { name: 'Blocking' })).getBoundingClientRect();
    const properties = details.getByRole('heading', { name: 'Properties' }).getBoundingClientRect();
    await expect(properties.left).toBeGreaterThan(blocking.right);
  }
};
