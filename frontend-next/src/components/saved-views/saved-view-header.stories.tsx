import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { startWorkflowStore } from '@/lib/workflow';
import { resetViews } from '@/testing/fake-client';
import { SavedViewMessage } from './saved-view-message';
import { SavedViewHeader } from './saved-view-header';
import { publish } from './store';
// Loaded with the story file, so a part that loads on demand is there at once: a test must not wait for the transform.
import '@/components/ui/toast';
import './saved-view-actions';
import '@/lib/mutator';
import './saved-view-name-box';
import './saved-views-sheet';

/** The address of the view "In progress" with `query` as what the list shows. */
const at = (query: string) => ({ url: `/items?view=${encodeURIComponent(`${query}&saved=in-progress`)}` });
const CHANGED = at('f.status=in-progress&f.priority=high');

const meta = {
  title: 'Organisms/SavedViewHeader',
  component: SavedViewHeader,
  parameters: { layout: 'padded', router: at('f.status=in-progress') },
  beforeEach: async () => {
    // The store outlives a story (in the app the frame holds it); the views of the story before are not the ones of this one.
    publish({ views: null });
    resetViews();
    await startWorkflowStore(client);
    // Without the live feed the connection is stale and every save is off.
    return startLiveStore();
  },
  args: { narrow: false },
  // The frame of the app renders the message; a story of the line brings it along.
  render: (args) => (
    <>
      <SavedViewHeader {...args} />
      <SavedViewMessage />
    </>
  )
} satisfies Meta<typeof SavedViewHeader>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const varPhone: Story = { args: { narrow: true }, globals: { viewport: { value: 'phone' } } };

export const stateChanged: Story = { parameters: { router: CHANGED } };

export const stateNotSaved: Story = { parameters: { router: { url: '/items?view=q%3Ddrawer' } } };

export const stateValueGone: Story = {
  beforeEach: () => resetViews([{ id: 'doing', name: 'In progress', query: 'f.status=in-progress&f.status=on-hold' }]),
  parameters: { router: { url: `/items?view=${encodeURIComponent('f.status=in-progress&f.status=on-hold&saved=doing')}` } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('“on-hold” no longer exists and was taken out of this view. Save to repair it.')).toBeVisible();
    await expect(canvas.getByText('Changed')).toBeVisible();
  }
};

export const interactionSave: Story = {
  parameters: { router: CHANGED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Save' }));
    await expect(await body.findByText('Saved “In progress”.')).toBeVisible();
    await waitFor(() => expect(canvas.queryByText('Changed')).toBeNull());
    await userEvent.click(body.getByRole('button', { name: 'Undo' }));
    await expect(await body.findByText('Restored “In progress”.')).toBeVisible();
    await expect(await canvas.findByText('Changed')).toBeVisible();
  }
};

export const interactionNewView: Story = {
  parameters: { router: CHANGED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Save as new view' }));
    const box = await canvas.findByRole('textbox', { name: 'Name of the new view' });
    await userEvent.type(box, 'ready{Enter}');
    await expect(await canvas.findByRole('alert')).toHaveTextContent('A view named “Ready” exists. Choose another name.');
    await userEvent.clear(box);
    await userEvent.type(box, 'Urgent{Enter}');
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Urgent' })).toBeVisible();
    await expect(await within(document.body).findByText('Saved the new view “Urgent”.')).toBeVisible();
  }
};

export const interactionCancel: Story = {
  parameters: { router: { url: '/items?view=q%3Ddrawer' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Save view' }));
    await canvas.findByRole('textbox', { name: 'Name of the new view' });
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('textbox')).toBeNull();
  }
};
