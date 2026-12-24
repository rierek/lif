import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { priorityGlyph } from '@/lib/glyphs';
import { INTERACTIONS, type Interaction } from '@/lib/interactions';
import { setColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { storeColouredTypeIcons } from '@/testing/coloured-type-icons';
import { workflow } from '@/testing/items';
import { HelpDialog } from './help-dialog';

/** Holds `open`, as the root of the app does. */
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

/** The Help button; it opens the legend (types, statuses and priorities from the workflow) and every built key, by where it holds. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help (?)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Legend and keys' });
    for (const [region, scope] of [['Keys everywhere', 'app'], ['Keys of an item in a list', 'item'], ['Keys of the edit form', 'form'], ['Keys of the Roadmap tree', 'roadmap']] as const) {
      const keys = within(within(dialog).getByRole('region', { name: region }));
      for (const entry of INTERACTIONS as readonly Interaction[]) {
        if (entry.scope === scope && entry.keys) await expect(keys.getByText(entry.label)).toBeInTheDocument();
      }
    }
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
  beforeEach: () => storeColouredTypeIcons(true),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Help (?)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Legend and keys' });
    const types = within(dialog).getByRole('region', { name: 'Type, the icon before a title' });
    const glyphs = () => [...types.querySelectorAll('svg')];
    const neutral = () => glyphs().every((g) => getComputedStyle(g).color === getComputedStyle(g.parentElement!).color);
    await waitFor(() => expect(neutral()).toBe(false));
    setColouredTypeIcons(false);
    await waitFor(() => expect(neutral()).toBe(true));
  }
};
