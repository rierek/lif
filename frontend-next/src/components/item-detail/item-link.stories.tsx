import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ItemLink } from './item-link';

const meta = {
  title: 'Molecules/ItemLink',
  component: ItemLink,
  parameters: { layout: 'padded' },
  args: { nav: { href: (id: string) => `#${id}`, open: fn(), scope: fn() }, id: 'demo-f004', title: 'Item drawer', children: 'Item drawer' }
} satisfies Meta<typeof ItemLink>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The title of an item as a link with its address, so it can also open in a new tab. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'Item drawer' })).toHaveAttribute('href', '#demo-f004');
  }
};

/** A plain click opens the item in the host; it does not follow the address. */
export const interactionOpen: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('link', { name: 'Item drawer' }));
    await expect(args.nav.open).toHaveBeenCalledWith('demo-f004');
  }
};
