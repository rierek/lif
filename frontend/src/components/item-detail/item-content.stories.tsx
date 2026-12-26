import type { Meta, StoryObj } from '@storybook/react-vite';
import type { ComponentProps } from 'react';
import { Provider } from 'urql';
import { expect, fn, userEvent, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemContent } from './item-content';
import { useItemDetail } from './use-item-detail';

/** The content with the answer its host asks for. */
function Content(props: Omit<ComponentProps<typeof ItemContent>, 'detail'>) {
  return <ItemContent {...props} detail={useItemDetail(props.id)} />;
}

const meta = {
  title: 'Organisms/ItemContent',
  component: Content,
  parameters: { layout: 'padded' },
  args: { id: 'demo-f004', nav: { href: (id: string) => `#${id}`, open: fn() } },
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
} satisfies Meta<typeof Content>;
export default meta;

type Story = StoryObj<typeof meta>;

/** In the side sheet: one column, properties first, then the children, the dependencies (empty groups say so) and the description. */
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
    const children = await details.findByRole('grid', { name: 'Children' });
    await expect(within(children).getAllByRole('row')).toHaveLength(3);
    const empty = await details.findAllByTestId('no-relations');
    await expect(empty.map((line) => line.textContent)).toContain('Not blocking anything');
    await expect(details.getByRole('heading', { name: 'Dependencies' })).toBeVisible();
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

/** An item without a description: the section stays and reads None, like the empty dependency groups. */
export const stateDescriptionNone: Story = {
  args: { id: 'demo-f011' },
  play: async ({ canvasElement }) => {
    const details = within(await within(canvasElement).findByTestId('details'));
    await expect(await details.findByTestId('no-description')).toHaveTextContent('None');
    await expect(details.getByRole('heading', { name: 'Description' })).toBeVisible();
  }
};

/** An ancestor above the parent is a link like the parent: a click opens it and leaves the list alone (beans-anfv). */
export const interactionAncestorOpens: Story = {
  args: { id: 'demo-t007' },
  play: async ({ canvasElement, args }) => {
    const above = within(await within(canvasElement).findByRole('navigation', { name: 'Ancestors' }));
    const epic = above.getByRole('link', { name: 'Items page' });
    await expect(epic).toHaveAttribute('href', '#demo-e002');
    await userEvent.click(epic);
    await expect(args.nav.open).toHaveBeenCalledWith('demo-e002');
  }
};
