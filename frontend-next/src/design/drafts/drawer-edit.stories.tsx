import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items } from '@/testing/items';
import { ParentStage, SheetStage } from './drawer-edit-drafts';

// Five questions about editing in the item drawer (beans-d3bc, package D): the head, the tags, the item menu, the conflict banner and the
// parent. Each shows today's drawer first. The controls click as in the app but write nothing: every value lives in the story.

const meta = {
  title: 'Drafts/DrawerEdit',
  parameters: { layout: 'padded' },
  // The content asks the fake server for the body of the item.
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: () => {
    reset(items);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;

/** Today: type, priority and ID above the title; read only. */
export const HeadToday: Story = { render: () => <SheetStage /> };

/** A: type, priority and status read as text; the pointer or the keyboard shows that they open a list. */
export const HeadQuiet: Story = { render: () => <SheetStage head="quiet" /> };

/** B: type, priority and status carry a chevron; the pencil next to the title is always there. */
export const HeadVisible: Story = { render: () => <SheetStage head="visible" /> };

/** Today: the tags are round pills, read only. */
export const TagsToday: Story = { render: () => <SheetStage /> };

/** A: each pill has an x; an "Add tag" button turns into a field with the tags of the store. */
export const TagsPills: Story = { render: () => <SheetStage tags="pills" /> };

/** B: one tag field that is always there: chips with an x, a place to type, the list of the store's tags. */
export const TagsField: Story = { render: () => <SheetStage tags="field" /> };

/** The item menu beside the ID: Complete, Scrap and Delete join the menu; each opens its dialog. */
export const ItemMenuProposal: Story = { render: () => <SheetStage menu /> };

/** A: the differences open inside the drawer, under the banner. */
export const ConflictInline: Story = { render: () => <SheetStage conflict="inline" /> };

/** B: the differences open in a wide dialog, the disk and the person's text in two columns. */
export const ConflictDialog: Story = { render: () => <SheetStage conflict="dialog" /> };

/** Today: the parent is a trail and a link; to change it a person edits the file. */
export const ParentToday: Story = { render: () => <ParentStage look="today" /> };

/** A: "Change" and "Remove" under the parent; Change turns the row into a search field. */
export const ParentInline: Story = { render: () => <ParentStage look="inline" /> };

/** B: one "Change" under the parent; it opens a dialog with the search, the list and "No parent". */
export const ParentDialog: Story = { render: () => <ParentStage look="dialog" /> };

/** The quiet head: a click on type, priority or status opens the list of its values; a pick replaces the shown value. */
export const interactionHeadQuiet: Story = {
  render: () => <SheetStage head="quiet" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const priority = await waitFor(() => canvas.getByRole('button', { name: /^Priority:/ }));
    const before = priority.getAttribute('aria-label');
    await userEvent.click(priority);
    const values = await screen.findAllByRole('menuitemradio');
    await userEvent.click(values.at(-1)!);
    await waitFor(() => expect(priority.getAttribute('aria-label')).not.toBe(before));
  }
};

/** Typing a name that does not exist offers to create it as a new parent. */
export const interactionParentCreate: Story = {
  render: () => <ParentStage look="inline" />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Change parent' }));
    const field = await screen.findByRole('combobox', { name: 'Parent' });
    await userEvent.type(field, 'Brand new');
    await expect(await screen.findByRole('option', { name: /Create “Brand new”/ })).toBeVisible();
  }
};

/** The tag field suggests the tags of the store and offers to create a new one. */
export const interactionTagsCreate: Story = {
  render: () => <SheetStage tags="pills" />,
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Add tag' }));
    const field = await screen.findByRole('combobox', { name: 'Add a tag' });
    await userEvent.type(field, 'brand new');
    await expect(await screen.findByRole('option', { name: /Add “brand new”/ })).toBeVisible();
  }
};

/** The pills: a click on the x takes the tag away. */
export const interactionTagsPills: Story = {
  render: () => <SheetStage tags="pills" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const remove = await waitFor(() => canvas.getByRole('button', { name: 'Remove tag web' }));
    await userEvent.click(remove);
    await expect(canvas.queryByRole('button', { name: 'Remove tag web' })).toBeNull();
  }
};
