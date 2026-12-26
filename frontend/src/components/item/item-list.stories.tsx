import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fireEvent, fn, userEvent, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemList } from './item-list';

// The children of a sample feature; one of them is blocked on the fake server.
const kids = items.filter((row) => row.parentId === 'demo-f005' || row.id === 'demo-t009' || row.id === 'demo-t010');

const meta = {
  title: 'Organisms/ItemList',
  component: ItemList,
  parameters: { layout: 'padded' },
  args: { label: 'Children', entries: kids.map((row) => ({ row })), onOpen: fn() },
  // The blocked glyph comes from the fake server, which holds the sample rows.
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  },
  // The width of the docked item drawer.
  render: (args) => (
    <div className="w-110 max-w-full">
      <ItemList {...args} />
    </div>
  )
} satisfies Meta<typeof ItemList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The children of an item in the drawer: type, title, ID, status glyph and the blocked glyph. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const grid = within(canvasElement).getByRole('grid', { name: 'Children' });
    await expect(within(grid).getAllByRole('row')).toHaveLength(kids.length);
    await expect(within(grid).getByTitle(kids[0].id)).toBeVisible();
    await expect(await within(grid).findAllByRole('img', { name: /^Blocked/ })).not.toHaveLength(0);
  }
};

/** A label after a title: a blocker that comes from an ancestor. */
export const varChips: Story = {
  args: { label: 'Blocked by', entries: kids.slice(0, 2).map((row, index) => ({ row, chips: index === 1 ? ['from a parent'] : undefined })) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('from a parent')).toBeVisible();
  }
};

/** Narrower than 24rem (a phone): the ID gives way to the title. */
export const varNarrow: Story = {
  render: (args) => (
    <div className="w-72">
      <ItemList {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTitle(kids[0].id)).not.toBeVisible();
  }
};

/** With `href` each title is a link to its item: a plain click opens the row and the link does not navigate; a click with a modifier is the browser's (a new tab) and does not open the row. */
export const varLinks: Story = {
  args: { href: (id: string) => `/items?item=${id}` },
  play: async ({ args, canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: kids[0].title });
    await expect(link).toHaveAttribute('href', `/items?item=${kids[0].id}`);
    // The story page must not leave: the default of the click is stopped on the link itself.
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link, { ctrlKey: true });
    await expect(args.onOpen).not.toHaveBeenCalled();
    await userEvent.click(link);
    await expect(args.onOpen).toHaveBeenCalledOnce();
    await expect(args.onOpen).toHaveBeenCalledWith(kids[0].id);
  }
};

/** A click or Enter on a row opens that item. */
export const interactionOpen: Story = {
  play: async ({ args, canvasElement }) => {
    const rows = within(canvasElement).getAllByRole('row');
    await userEvent.click(rows[0]);
    await expect(args.onOpen).toHaveBeenCalledWith(kids[0].id);
    rows[1].focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpen).toHaveBeenCalledWith(kids[1].id);
  }
};
