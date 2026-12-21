import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ComponentProps } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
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
      onClose={(how) => {
        onClose(how);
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

/** Modal at the bottom edge (phone): the heading takes the focus; Close asks the host to close, as `button`. */
export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole('button', { name: 'Open details' }));
    // Each step waits for its own condition, so a slow frame under a loaded test run cannot overtake it: the popup ends its entry
    // transition, the heading takes the focus, then Close is pressed and its callback awaited.
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer' });
    await waitFor(() => expect(dialog).not.toHaveAttribute('data-starting-style'), { timeout: 3000 });
    const heading = within(dialog).getByRole('heading', { name: 'Item drawer' });
    await waitFor(() => expect(heading).toHaveFocus(), { timeout: 3000 });
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalledWith('button'));
  }
};

/** A trail above the head (the earlier steps of a stack, or a path): it stays with the head and comes before the lead in the reading order. */
export const varTrail: Story = {
  args: { trail: <Text variant="description">Earlier step</Text> },
  play: async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Open details' }));
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer' });
    await expect(within(dialog).getByText('Earlier step')).toBeVisible();
  }
};

/** Docked in the side column of a SplitView (desk): not modal, the height of the column; Expand takes the whole width. */
export const varDocked: Story = {
  args: { docked: true },
  play: async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Expand' }));
    await expect(await screen.findByRole('button', { name: 'Collapse' })).toBeVisible();
    await expect(screen.queryByText('The list')).not.toBeVisible();
  }
};

/** A sheet that opens beside the one the person works in leaves the focus where it is. */
export const stateWithoutFocus: Story = {
  args: { autoFocus: false },
  play: async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Open details' }));
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer' });
    await waitFor(() => expect(dialog).not.toHaveAttribute('data-starting-style'), { timeout: 3000 });
    await expect(within(dialog).getByRole('heading', { name: 'Item drawer' })).not.toHaveFocus();
  }
};
