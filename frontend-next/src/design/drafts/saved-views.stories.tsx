import type { Meta, StoryObj } from '@storybook/react-vite';
import { Provider } from 'urql';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { startBlockedStore } from '@/lib/blocked';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { workflowStore } from '@/lib/workflow';
import { reset } from '@/testing/fake-client';
import { VIEW_ROWS, VIEW_WORKFLOW } from '@/testing/saved-views';
import { ViewsStage } from './saved-views-drafts';

// Five look questions about saved views (beans-m7h6, view sheet "Saved views"). Every canvas is the whole items page on the same sample:
// Ready 12, In progress 4, To review 7 (home page), Roadmap, and a long name that finds nothing. Nothing is written.

const meta = {
  title: 'Drafts/SavedViews',
  parameters: { layout: 'fullscreen', router: { url: '/items' } },
  decorators: [
    (Story) => (
      <Provider value={client}>
        <Story />
      </Provider>
    )
  ],
  beforeEach: async () => {
    reset(VIEW_ROWS);
    await workflowStore.load(async () => VIEW_WORKFLOW);
    const stops = [startLiveStore(), startBlockedStore(client)];
    return () => stops.forEach((stop) => stop());
  }
} satisfies Meta;
export default meta;

type Story = StoryObj<typeof meta>;
const tablet = { viewport: { value: 'tablet' } };
const phone = { viewport: { value: 'phone' } };

/** Plain: a small heading "Views", below it the views in rows as high as Items. */
export const SidebarPlain: Story = { render: () => <ViewsStage sidebar="plain" /> };

/** A: the same heading, but lower rows, so more views fit and Items and Trash stay the larger entries. */
export const SidebarTight: Story = { render: () => <ViewsStage sidebar="tight" /> };

/** B: no heading; the views stand indented below Items with a thin line at their left. */
export const SidebarUnderItems: Story = { render: () => <ViewsStage sidebar="under" /> };

/** Plain: every view has the list icon that Items has. */
export const IconsPlain: Story = { render: () => <ViewsStage icons="plain" /> };

/** A: the icon says what the view filters: its status, Ready, Roadmap, else the list icon. */
export const IconsByFilter: Story = { render: () => <ViewsStage icons="filter" /> };

/** B: no icon; only the names, in line with the names above. */
export const IconsNone: Story = { render: () => <ViewsStage icons="none" /> };

/** Plain: one icon per view; the name appears under the mouse. */
export const CollapsedPlain: Story = { globals: tablet, render: () => <ViewsStage variant="tablet" collapsed="plain" /> };

/** A: one "Views" icon that opens a small list with names, numbers and the house. */
export const CollapsedOneIcon: Story = { globals: tablet, render: () => <ViewsStage variant="tablet" collapsed="one" /> };

/** B: each view shows the first two letters of its name. */
export const CollapsedShortNames: Story = { globals: tablet, render: () => <ViewsStage variant="tablet" collapsed="short" /> };

/** Plain: "Changed" after the name and three equal framed buttons at the end of the line. */
export const ChangedPlain: Story = { render: () => <ViewsStage changed="plain" change /> };

/** A: "Changed" as a small framed label; only Save has a frame. */
export const ChangedSaveLeads: Story = { render: () => <ViewsStage changed="leads" change /> };

/** B: the title shows the label only; the buttons stand below the toolbar beside the filter chips. */
export const ChangedFilterLine: Story = { render: () => <ViewsStage changed="filters" change /> };

/** C: the word "Changed" is a button that opens a menu with the three actions. */
export const ChangedOneButton: Story = { render: () => <ViewsStage changed="one" change /> };

/** Plain: a button "Views" above the toolbar; the name of the open view is not shown. */
export const PhonePlain: Story = { globals: phone, render: () => <ViewsStage variant="phone" phone="plain" /> };

/** A: the name of the open view with a small arrow is the button. */
export const PhoneNameIsButton: Story = { globals: phone, render: () => <ViewsStage variant="phone" phone="name" /> };

/** B: the name of the open view on the left, the button "Views" on the right. */
export const PhoneNameAndButton: Story = { globals: phone, render: () => <ViewsStage variant="phone" phone="both" /> };

// Proofs that the drafts behave as the view sheet says; the docs page does not show them.

/** A changed view says so; Discard takes the change back, Save keeps it and offers Undo, which brings "Changed" back. */
export const interactionSave: Story = {
  render: () => <ViewsStage change />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Changed')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(canvas.queryByText('Changed')).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Ready' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Save' }));
    await expect(await canvas.findByText('Saved “To review”.')).toBeVisible();
    await expect(canvas.queryByText('Changed')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(await canvas.findByText('Changed')).toBeVisible();
  }
};

/** A taken name is refused and the text stays; a free name makes a new view, which is the open one. */
export const interactionNewView: Story = {
  render: () => <ViewsStage change />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Save as new view' }));
    const box = canvas.getByRole('textbox', { name: 'Name of the new view' });
    await userEvent.type(box, 'ready{Enter}');
    await expect(canvas.getByRole('alert')).toHaveTextContent('A view named “Ready” exists. Choose another name.');
    await expect(box).toHaveValue('ready');
    await userEvent.clear(box);
    await userEvent.type(box, 'High to review{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: 'High to review' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'High to review, 2 items' })).toHaveAttribute('aria-current', 'page');
  }
};

/** The menu of an entry renames, and deletes without a question; Undo brings the view back as the open one. */
export const interactionManage: Story = {
  render: () => <ViewsStage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Actions for To review' }));
    await userEvent.click(await body.findByRole('menuitem', { name: 'Delete' }));
    await expect(await canvas.findByRole('button', { name: 'Save view' })).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 1, name: 'Items' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Undo' }));
    await expect(await canvas.findByRole('heading', { level: 1, name: 'To review' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Actions for Ready' }));
    await userEvent.click(await body.findByRole('menuitem', { name: 'Rename' }));
    const box = await canvas.findByRole('textbox', { name: 'New name of Ready' });
    await userEvent.clear(box);
    await userEvent.type(box, 'Next up{Enter}');
    await expect(await canvas.findByRole('link', { name: 'Next up, 12 items' })).toBeVisible();
  }
};

/** A view that finds nothing names itself; a view without a filter shows no number and opens the Roadmap. */
export const interactionOpen: Story = {
  render: () => <ViewsStage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: 'Release blockers of the web UI line, 0 items' }));
    await expect(await canvas.findByText('Nothing in 23 items matches “Release blockers of the web UI line”.')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Edit filter' }));
    await expect(await within(document.body).findByRole('dialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
    await userEvent.click(canvas.getByRole('link', { name: 'Roadmap' }));
    await expect(await canvas.findByRole('treegrid')).toBeVisible();
    await expect(canvas.queryByText('Changed')).toBeNull();
  }
};

/** Phone: the button opens the sheet, a tap on a name opens the view and closes the sheet. */
export const interactionPhoneSheet: Story = {
  globals: phone,
  render: () => <ViewsStage variant="phone" phone="both" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Views' }));
    const sheet = await body.findByRole('dialog', { name: 'Views' });
    await userEvent.click(within(sheet).getByRole('link', { name: 'In progress, 4 items' }));
    await waitFor(() => expect(body.queryByRole('dialog')).toBeNull());
    await expect(canvas.getByRole('heading', { level: 1, name: 'In progress' })).toBeVisible();
  }
};
