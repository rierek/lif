import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Provider } from 'urql';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { SplitView } from '@/components/ui/split-view';
import { Text } from '@/components/ui/text';
import { client } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ItemContent } from './item-content';
import { ItemSideSheet } from './item-side-sheet';

/** The items page docks the sheet in the side column of its SplitView (desk), or opens it modal (phone); the story does the same. */
function Host({ id: first, docked }: { id: string; docked: boolean }) {
  // The host opens the item a link names, as the items page does: a link in the content changes the item the sheet shows.
  const [id, setId] = useState(first);
  const nav = { href: (to: string) => `#${to}`, open: setId, scope: () => {} };
  const [open, setOpen] = useState(docked);
  const [expanded, setExpanded] = useState(false);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const sheet = (
    <ItemSideSheet
      id={id}
      open={open && (!docked || dock !== null)}
      docked={docked}
      dock={dock}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onClose={() => setOpen(false)}
      onClosed={() => {}}
    >
      <ItemContent key={id} id={id} nav={nav} />
    </ItemSideSheet>
  );
  return (
    <SplitView
      docked={docked}
      expanded={expanded}
      sideLabel="Item"
      sideHeight="32rem"
      sideRef={setDock}
      main={<Text variant="body">The list</Text>}
      side={sheet}
    />
  );
}

const meta = {
  title: 'Organisms/ItemSideSheet',
  component: Host,
  parameters: { layout: 'padded' },
  args: { id: 'demo-f004', docked: true },
  // The content asks the fake server for the body.
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  // The sheet reads the item from the live store; the fake server holds the sample rows.
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta<typeof Host>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Docked beside the list (desk): the title from the store, the ID and status under it, then the content of the item. */
export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole('dialog', { name: 'Item drawer' })).toBeVisible();
    await screen.findByText('one item');
  }
};

/** An item the store does not hold: the title is its ID, and the content asks the server. */
export const stateItemUnknown: Story = {
  args: { id: 'demo-x999' },
  play: async () => {
    await expect(await screen.findByRole('heading', { name: 'demo-x999' })).toBeVisible();
  }
};

/** Expand takes the whole width; Close asks the host to close. */
export const interactionExpand: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Expand' }));
    await expect(screen.queryByText('The list')).not.toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Item drawer' })).toBeNull());
  }
};

/** The parent link of the content opens the parent in the same sheet. */
export const interactionParentOpens: Story = {
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer' });
    await userEvent.click(await within(dialog).findByRole('link', { name: 'Items page' }));
    await expect(await screen.findByRole('dialog', { name: 'Items page' })).toBeVisible();
  }
};
