import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { items } from '@/testing/items';
import { BulkTagMenu } from './bulk-tag-menu';

const rows = items.filter((row) => ['demo-t006', 'demo-t007'].includes(row.id));

const meta = {
  title: 'Molecules/BulkTagMenu',
  component: BulkTagMenu,
  parameters: { layout: 'padded' },
  args: { rows, options: ['a11y', 'design', 'web'], disabled: null, onAdd: fn(), onRemove: fn() }
} satisfies Meta<typeof BulkTagMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The tags of the checked items, each with how many have it; a press takes the tag from all of them. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Tags' }));
    await userEvent.click(await screen.findByRole('button', { name: /^a11y\s*1$/ }));
    await expect(args.onRemove).toHaveBeenCalledWith('a11y');
  }
};

/** Off with a reason: no panel opens. */
export const stateOff: Story = {
  args: { disabled: 'The server refuses changes.' },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Tags' }));
    await expect(screen.queryByRole('dialog')).toBeNull();
  }
};

/** Add a tag: every option says how many items it changes; a text that names no tag can be added as a new one. */
export const interactionAddTag: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Tags' }));
    const field = await screen.findByRole('combobox', { name: 'Add a tag to the checked items' });
    await userEvent.type(field, 'fresh');
    await userEvent.click(await screen.findByRole('option', { name: /Add “fresh” as a new tag · changes 2 · already 0/ }));
    await expect(args.onAdd).toHaveBeenCalledWith('fresh');
  }
};
