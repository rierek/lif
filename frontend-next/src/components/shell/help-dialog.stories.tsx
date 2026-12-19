import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { TREE_KEYS } from '@/lib/use-tree-keys';
import { HelpDialog } from './help-dialog';

/** Holds `open`, as the page does. */
function Stateful({ tree }: { tree?: boolean }) {
  const [open, setOpen] = useState(false);
  return <HelpDialog open={open} onOpenChange={setOpen} tree={tree} />;
}

const meta = {
  title: 'Organisms/HelpDialog',
  component: HelpDialog,
  parameters: { layout: 'padded' },
  args: { open: false, onOpenChange: fn() },
  render: function Render({ tree }) {
    return <Stateful tree={tree} />;
  }
} satisfies Meta<typeof HelpDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The Help button; it opens the key: types and statuses from the workflow, and every key of the tree. */
export const Default: Story = {
  args: { tree: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help (?)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Roadmap key' });
    const keys = within(within(dialog).getByRole('region', { name: 'Keys' }));
    for (const { action } of TREE_KEYS) await expect(keys.getByText(action)).toBeInTheDocument();
  }
};

/** A page without a tree (Items): the "Key" holds types and statuses only, and the button does not name `?`. */
export const varPlain: Story = {
  args: { tree: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help' }));
    const dialog = await screen.findByRole('dialog', { name: 'Key' });
    await expect(within(dialog).queryByRole('region', { name: 'Keys' })).toBeNull();
    await expect(within(dialog).getByRole('region', { name: 'Status, the glyph in its column' })).toBeInTheDocument();
  }
};
