import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, within } from 'storybook/test';
import { TREE_KEYS } from '@/lib/use-tree-keys';
import { HelpDialog } from './help-dialog';

/** Holds `open`, as the page does. */
function Stateful() {
  const [open, setOpen] = useState(false);
  return <HelpDialog open={open} onOpenChange={setOpen} />;
}

const meta = {
  title: 'Organisms/HelpDialog',
  component: HelpDialog,
  parameters: { layout: 'padded' },
  args: { open: false, onOpenChange: fn() },
  render: function Render() {
    return <Stateful />;
  }
} satisfies Meta<typeof HelpDialog>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The Help button; it opens the key: types and statuses from the workflow, and every key of the tree. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help (?)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Roadmap key' });
    const keys = within(within(dialog).getByRole('region', { name: 'Keys' }));
    for (const { action } of TREE_KEYS) await expect(keys.getByText(action)).toBeInTheDocument();
  }
};
