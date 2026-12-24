import type { Meta, StoryObj } from '@storybook/react-vite';
import { Layers } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { expect, fn, screen, userEvent } from 'storybook/test';
import { stackWidth } from '@/lib/sheet-stack';
import { DrawerSpine } from './drawer-spine';
import { SheetStack } from './sheet-stack';
import { SplitView } from './split-view';
import { Text } from './text';

/** A sample sheet that docks into its column, as the item side sheet does. */
const Sheet = ({ dock, name }: { dock: HTMLElement; name: string }) =>
  createPortal(
    <section aria-label={name} className="h-(--dock-h) rounded-md border border-border bg-drawer p-4 text-text">
      {name}
    </section>,
    dock
  );

/** The page keeps the side column; the story keeps it here. The newest `sheets` steps show in full, the older ones fold. */
function Host({ steps, sheets, expanded, onBack }: { steps: readonly string[]; sheets: number; expanded: boolean; onBack: (name: string) => void }) {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const full = Math.max(0, steps.length - sheets);
  const entries = steps.slice(expanded ? -1 : 0).map((name, at) => {
    const index = expanded ? steps.length - 1 : at;
    return index < full
      ? {
          key: name,
          spine: (
            <DrawerSpine orientation="vertical" label={`Back to ${name}`} glyph={<Layers aria-hidden className="size-4 shrink-0" />} onClick={() => onBack(name)}>
              {name}
            </DrawerSpine>
          )
        }
      : { key: name, sheet: (column: HTMLElement) => <Sheet dock={column} name={name} /> };
  });
  return (
    <SplitView
      docked
      expanded={expanded}
      sideWidth={stackWidth(steps.length, sheets)}
      sideLabel="Stack"
      sideHeight="16rem"
      sideRef={setDock}
      main={<Text variant="body">The list</Text>}
      side={<SheetStack dock={dock} entries={entries} expanded={expanded} />}
    />
  );
}

const meta = {
  title: 'Layouts/SheetStack',
  component: Host,
  parameters: { layout: 'padded' },
  args: { steps: ['Items page', 'Search and facets'], sheets: 1, expanded: false, onBack: fn() }
} satisfies Meta<typeof Host>;
export default meta;

type Story = StoryObj<typeof meta>;

/** An older step as a spine, the newest as a sheet of 28rem, side by side in the column; a spine is as tall as the sheet. */
export const Default: Story = {
  play: async ({ args }) => {
    const spine = await screen.findByRole('button', { name: 'Back to Items page' });
    const sheet = await screen.findByRole('region', { name: 'Search and facets' });
    await expect(sheet.getBoundingClientRect().width).toBe(28 * 16);
    await expect(spine.getBoundingClientRect().height).toBe(sheet.getBoundingClientRect().height);
    await userEvent.click(spine);
    await expect(args.onBack).toHaveBeenCalledWith('Items page');
  }
};

/** Two sheets in full beside one spine: each sheet has a column of its own. */
export const varTwoSheets: Story = {
  args: { steps: ['Release', 'Items page', 'Search and facets'], sheets: 2 },
  play: async () => {
    const older = await screen.findByRole('region', { name: 'Items page' });
    const newest = await screen.findByRole('region', { name: 'Search and facets' });
    await expect(older.getBoundingClientRect().right).toBeLessThanOrEqual(newest.getBoundingClientRect().left);
    await expect(screen.getByRole('button', { name: 'Back to Release' })).toBeVisible();
  }
};

/** Expanded: the newest sheet takes the whole column, the spines are gone. */
export const stateExpanded: Story = {
  args: { expanded: true },
  play: async () => {
    await expect(screen.queryByRole('button', { name: 'Back to Items page' })).toBeNull();
    const sheet = await screen.findByRole('region', { name: 'Search and facets' });
    await expect(sheet.getBoundingClientRect().width).toBeGreaterThan(28 * 16);
  }
};
