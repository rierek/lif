import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { BulkLinkMenu } from './bulk-link-menu';

const rows = items.filter((row) => ['demo-e002', 'demo-t009'].includes(row.id));

const meta = {
  title: 'Molecules/BulkLinkMenu',
  component: BulkLinkMenu,
  parameters: { layout: 'padded' },
  argTypes: { direction: { control: 'radio', options: ['blockedBy', 'blocking'] } },
  args: { direction: 'blockedBy', rows, disabled: null, onAdd: fn(), onRemove: fn(), fetchIds: () => Promise.resolve(['demo-b008']) },
  beforeEach: () => {
    reset(items);
    return startLiveStore();
  }
} satisfies Meta<typeof BulkLinkMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The items a checked item is blocked by, each with how many; a press removes the link from all of them. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Blocked by' }));
    const linked = await screen.findByRole('button', { name: /demo-t010\s*on 2 items$/ }, { timeout: 10000 });
    await userEvent.click(linked);
    await expect(args.onRemove).toHaveBeenCalledWith('demo-t010');
  }
};

/** The other direction: the items the checked items block. */
export const varBlocking: Story = {
  args: { direction: 'blocking' },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Blocking' }));
    await expect(await screen.findByText('No links to remove.')).toBeVisible();
  }
};

/** Off with a reason: no panel opens. */
export const stateOff: Story = {
  args: { disabled: 'The server refuses changes.' },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Blocked by' }));
    await expect(screen.queryByRole('dialog')).toBeNull();
  }
};

/** Add: a search for the other item; a pick links every checked item with it. */
export const interactionAdd: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Blocked by' }));
    const field = await screen.findByRole('combobox', { name: 'Add blocked by' });
    await userEvent.type(field, 'focus');
    await userEvent.click(await screen.findByRole('option', { name: /demo-b008/ }, { timeout: 10000 }));
    await expect(args.onAdd).toHaveBeenCalledWith('demo-b008');
  }
};
