import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { startWorkflowStore } from '@/lib/workflow';
import { resetViews } from '@/testing/fake-client';
// Loaded with the story file, so a part that loads on demand is there at once: a test must not wait for the transform.
import '@/lib/mutator';
import './saved-view-name-box';
import { SavedViewActions } from './saved-view-actions';

const meta = {
  title: 'Organisms/SavedViewActions',
  component: SavedViewActions,
  parameters: { layout: 'padded', router: { url: `/items?view=${encodeURIComponent('f.priority=high&saved=ready')}` } },
  beforeEach: async () => {
    resetViews();
    await startWorkflowStore(client);
    return startLiveStore();
  },
  args: { phone: false, narrow: false, unsaved: false, say: fn() }
} satisfies Meta<typeof SavedViewActions>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const stateNotSaved: Story = { args: { unsaved: true }, parameters: { router: { url: '/items?view=q%3Ddrawer' } } };

export const interactionSave: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(args.say).toHaveBeenCalledWith('Saved “Ready”.', expect.any(Function)));
  }
};
