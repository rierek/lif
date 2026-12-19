import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { expect, within } from 'storybook/test';
import { SplitView } from './split-view';

/** A sample panel that portals itself into the side column, as the side sheet does. */
const Panel = ({ dock }: { dock: HTMLElement | null }) =>
  dock && createPortal(<div className="h-(--dock-h) rounded-md border border-border bg-drawer p-4 text-text">Side panel</div>, dock);

/** The page keeps the side column; the story keeps it here. */
function WithPanel(props: Omit<ComponentProps<typeof SplitView>, 'main' | 'side' | 'sideRef'>) {
  const [dock, setDock] = useState<HTMLElement | null>(null);
  return (
    <SplitView
      {...props}
      sideRef={setDock}
      main={<div className="border border-border bg-inset p-4 text-text">Main content: the list</div>}
      side={<Panel dock={dock} />}
    />
  );
}

const meta = {
  title: 'Layouts/SplitView',
  component: WithPanel,
  parameters: { layout: 'padded' },
  args: { docked: true, expanded: false, sideLabel: 'Item', sideHeight: '12rem' }
} satisfies Meta<typeof WithPanel>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The main content and the side column of 28rem beside it; the panel takes its height from `sideHeight`. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const side = within(canvasElement).getByRole('complementary', { name: 'Item' });
    await expect(side.getBoundingClientRect().width).toBe(28 * 16);
    await expect(within(side).getByText('Side panel').getBoundingClientRect().height).toBe(12 * 16);
  }
};

/** The side column takes the whole width; the main content leaves the view and the accessibility tree. */
export const Variant_Expanded: Story = {
  args: { expanded: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText('Main content: the list')).not.toBeVisible();
  }
};

/** Not docked (phone): no side column, the main content has the whole width. */
export const Variant_Undocked: Story = {
  args: { docked: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('complementary')).toBeNull();
  }
};
