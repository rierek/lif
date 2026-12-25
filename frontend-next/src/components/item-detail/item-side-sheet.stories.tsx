import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Provider } from 'urql';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { SplitView } from '@/components/ui/split-view';
import { Text } from '@/components/ui/text';
import { client, connection } from '@/lib/client';
import { startBlockedStore } from '@/lib/blocked';
import { startLiveStore } from '@/lib/live';
import { itemActions } from '@/lib/interaction-core';
import { useItemEdit } from '@/lib/use-item-edit';
import { useWorkflow } from '@/lib/workflow';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';

/** The sample, with one finished task moved into the archive. */
const withArchived = items.map((row) => (row.id === 'demo-t006' ? { ...row, archived: true } : row));
import { ItemContent } from './item-content';
import { ItemSideSheet } from './item-side-sheet';

/** The items page docks the sheet in the side column of its SplitView (desk), or opens it modal (phone); the story does the same. */
function Host({ id: first, docked, editing: startEditing = false }: { id: string; docked: boolean; editing?: boolean }) {
  const [editing, setEditing] = useState(startEditing);
  // The host opens the item a link names, as the items page does: a link in the content changes the item the sheet shows.
  const [id, setId] = useState(first);
  const nav = { href: (to: string) => `#${to}`, open: setId, scope: () => {} };
  const [open, setOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const edit = useItemEdit(id, editing, setEditing, { close: () => setOpen(false), stayed: () => {} });
  const workflow = useWorkflow();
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
      edit={edit}
      onEditingChange={setEditing}
      actions={(row) => itemActions(id, { finished: workflow.status(row.status).archive, archived: row.archived, archive: () => {}, unarchive: () => {} })}
    >
      {(detail) => <ItemContent key={id} id={id} nav={nav} detail={detail} />}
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
  // The edit form holds a navigation while it has changes: the sheet runs inside a router.
  parameters: { layout: 'padded', router: { url: '/' } },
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
    connection.frame(true);
    const stops = [startLiveStore(), startBlockedStore(client), () => connection.lost()];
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

/** The edit form in place of the content: the head names the form and keeps the status menu; Save and Cancel at the foot. */
export const varEditing: Story = {
  args: { editing: true },
  play: async () => {
    const form = await screen.findByRole('form', { name: 'Edit item' }, { timeout: 10000 });
    await expect(within(form).getByRole('textbox', { name: 'Title' })).toHaveValue('Item drawer');
    await expect(screen.getByRole('button', { name: /^Status: / })).toBeVisible();
  }
};

/** An item the store does not hold: the title is its ID, and the content asks the server. */
export const stateItemUnknown: Story = {
  args: { id: 'demo-x999' },
  play: async () => {
    await expect(await screen.findByRole('heading', { name: 'demo-x999' })).toBeVisible();
  }
};

/**
 * An archived item is in no list: the head names it from the server's answer, with its status, the mark "Archived" and "Unarchive",
 * and no control that edits it.
 */
export const stateArchived: Story = {
  args: { id: 'demo-t006' },
  beforeEach: () => reset(withArchived),
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: /Return focus to the row/ });
    await expect(within(dialog).getByText('Archived')).toBeVisible();
    await expect(within(dialog).getByRole('button', { name: 'Unarchive' })).toBeVisible();
    await expect(within(dialog).queryByRole('button', { name: /^Status: / })).toBeNull();
    await expect(within(dialog).queryByRole('button', { name: 'Edit item' })).toBeNull();
  }
};

/** The phone's sheet of a finished item: the button "Archive" beside the status (the desk has the menu entry only). */
export const stateFinishedPhone: Story = {
  args: { id: 'demo-t006', docked: false },
  globals: { viewport: { value: 'phone' } },
  play: async () => {
    await expect(await screen.findByRole('button', { name: 'Archive' })).toBeVisible();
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

/** The status in the head is a one-click menu of the open statuses: a pick saves at once. */
export const interactionStatusMenu: Story = {
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer' });
    const status = await within(dialog).findByRole('button', { name: /^Status: / });
    await userEvent.click(status);
    const values = await screen.findAllByRole('menuitemradio');
    const other = values.find((value) => value.getAttribute('aria-checked') !== 'true')!;
    const name = other.textContent!;
    await userEvent.click(other);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: `Status: ${name}` })).toBeVisible());
  }
};

/** The pencil opens the form; Cancel with a change asks "Discard changes?", and Discard returns to the read view. */
export const interactionDiscard: Story = {
  play: async () => {
    const dialog = await screen.findByRole('dialog', { name: 'Item drawer' });
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Edit item' }));
    const form = await screen.findByRole('form', { name: 'Edit item' }, { timeout: 10000 });
    await userEvent.type(within(form).getByRole('textbox', { name: 'Title' }), 'Renamed');
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    const ask = await screen.findByRole('dialog', { name: 'Discard changes?' }, { timeout: 10000 });
    await userEvent.click(within(ask).getByRole('button', { name: 'Discard' }));
    await expect(await screen.findByRole('dialog', { name: 'Item drawer' })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit item' })).toBeNull());
  }
};
