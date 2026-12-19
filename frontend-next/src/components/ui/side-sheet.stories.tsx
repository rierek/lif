import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test';
import { Button } from './button';
import { SideSheet } from './side-sheet';
import { SplitView } from './split-view';
import { Text } from './text';

/**
 * The host keeps `open` and `expanded`; the story keeps them here. Docked, the sheet starts open in a SplitView; modal, a button opens
 * it, so the docs page is not covered.
 */
function Host({ docked, onClose, ...props }: Omit<ComponentProps<typeof SideSheet>, 'open' | 'dock' | 'expanded' | 'onExpandedChange' | 'onClosed'>) {
  const [open, setOpen] = useState(docked);
  const [expanded, setExpanded] = useState(false);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const sheet = (
    <SideSheet
      {...props}
      open={open && (!docked || dock !== null)}
      docked={docked}
      dock={dock}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
      onClosed={() => {}}
    />
  );
  return docked ? (
    <SplitView docked expanded={expanded} sideLabel="Details" sideHeight="20rem" sideRef={setDock} main={<Text variant="body">The list</Text>} side={sheet} />
  ) : (
    <>
      <Button appearance="outline" onClick={() => setOpen(true)}>
        Open details
      </Button>
      {sheet}
    </>
  );
}

const meta = {
  title: 'Molecules/SideSheet',
  component: Host,
  parameters: { layout: 'padded' },
  args: {
    docked: false,
    title: 'Item drawer',
    meta: <Text variant="id">demo-f004</Text>,
    children: <Text variant="body">The details of the item.</Text>,
    onClose: fn()
  }
} satisfies Meta<typeof Host>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Modal at the edge (phone): the heading takes the focus; Close asks the host to close. */
export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole('button', { name: 'Open details' }));
    const heading = await screen.findByRole('heading', { name: 'Item drawer' });
    await waitFor(() => expect(heading).toHaveFocus());
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await expect(args.onClose).toHaveBeenCalled();
  }
};

/** Docked in the side column of a SplitView (desk): not modal, the height of the column; Expand takes the whole width. */
export const Variant_Docked: Story = {
  args: { docked: true },
  play: async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Expand' }));
    await expect(await screen.findByRole('button', { name: 'Collapse' })).toBeVisible();
    await expect(screen.queryByText('The list')).not.toBeVisible();
  }
};
