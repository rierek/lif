import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { priorityGlyph } from '@/lib/glyphs';
import { setColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { TREE_KEYS } from '@/lib/use-tree-keys';
import { storeColouredTypeIcons } from '@/testing/coloured-type-icons';
import { workflow } from '@/testing/items';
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

/** The Help button; it opens the legend: types, statuses and priorities from the workflow, and every key of the tree. */
export const Default: Story = {
  args: { tree: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help (?)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Legend and keys' });
    const keys = within(within(dialog).getByRole('region', { name: 'Keys' }));
    for (const { action } of TREE_KEYS) await expect(keys.getByText(action)).toBeInTheDocument();
  }
};

/** A view without a tree (List): the "Legend" holds icons and symbols only, and the button does not name `?`. */
export const varPlain: Story = {
  args: { tree: false },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help' }));
    const dialog = await screen.findByRole('dialog', { name: 'Legend' });
    await expect(within(dialog).queryByRole('region', { name: 'Keys' })).toBeNull();
    await expect(within(dialog).getByRole('region', { name: 'Status, the glyph in its column' })).toBeInTheDocument();
    // Every priority with its symbol (deferred an icon) and what it means.
    const priorities = within(within(dialog).getByRole('region', { name: 'Priority, the symbol before a name' }));
    for (const { name, description, symbol } of workflow.priorities) {
      await expect(priorities.getByText(name)).toBeInTheDocument();
      await expect(priorities.getByText(description!)).toBeInTheDocument();
      // The symbol is the configured text, or an icon where the priority has one.
      await expect(priorities.getByText(name).closest('div')!.querySelector('svg') !== null).toBe(priorityGlyph(symbol ?? '') !== undefined);
    }
  }
};

/** "Coloured type icons" off in the app settings: the type icons of the key take the text colour as well. */
export const stateTypeIconsNeutral: Story = {
  args: { tree: false },
  beforeEach: () => storeColouredTypeIcons(true),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help' }));
    const dialog = await screen.findByRole('dialog', { name: 'Legend' });
    const types = within(dialog).getByRole('region', { name: 'Type, the icon before a title' });
    const glyphs = () => [...types.querySelectorAll('svg')];
    const neutral = () => glyphs().every((g) => getComputedStyle(g).color === getComputedStyle(g.parentElement!).color);
    await waitFor(() => expect(neutral()).toBe(false));
    setColouredTypeIcons(false);
    await waitFor(() => expect(neutral()).toBe(true));
  }
};
