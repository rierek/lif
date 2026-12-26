import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { BulkParentMenu } from './bulk-parent-menu';

const rows = items.filter((row) => ['demo-t006', 'demo-t007'].includes(row.id));
const parents = items.filter((row) => row.id.startsWith('demo-f')).map((row) => row.id);

const meta = {
  title: 'Molecules/BulkParentMenu',
  component: BulkParentMenu,
  parameters: { layout: 'padded' },
  args: { rows, disabled: null, onPick: fn(), onClear: fn(), onCreate: fn(), fetchIds: () => Promise.resolve(parents) },
  beforeEach: () => {
    reset(items);
    return startLiveStore();
  }
} satisfies Meta<typeof BulkParentMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A search over the items that may hold every checked one, and "No parent" at the foot. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Parent' }));
    await userEvent.click(await screen.findByText('No parent'));
    await expect(args.onClear).toHaveBeenCalled();
  }
};

/** Off with a reason: no panel opens. */
export const stateOff: Story = {
  args: { disabled: 'The server refuses changes.' },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Parent' }));
    await expect(screen.queryByRole('dialog')).toBeNull();
  }
};

/** A title that names no item is offered as a new parent of the first eligible type. */
export const interactionCreate: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Parent' }));
    const field = await screen.findByRole('combobox', { name: 'Parent of the checked items' });
    await userEvent.type(field, 'Brand new');
    await userEvent.click(await screen.findByRole('option', { name: /Create “Brand new” as / }, { timeout: 10000 }));
    await expect(args.onCreate).toHaveBeenCalledWith('Brand new', expect.any(String));
  }
};
