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
import { currentState } from './store';

const meta = {
  title: 'Molecules/SavedViewActions',
  component: SavedViewActions,
  parameters: { layout: 'padded', router: { url: `/items?view=${encodeURIComponent('f.priority=high&saved=ready')}` } },
  beforeEach: async () => {
    resetViews();
    await startWorkflowStore(client);
    return startLiveStore();
  },
  args: { naming: null, problem: null, onDone: fn(), onBox: fn() }
} satisfies Meta<typeof SavedViewActions>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The box of a new view. */
export const stateNaming: Story = { args: { naming: 'new' } };

/** A refused save under the title. */
export const stateRefused: Story = { args: { problem: 'Could not save the view: the disk is full.' } };

export const interactionNewView: Story = {
  args: { naming: 'new' },
  play: async ({ args, canvasElement }) => {
    await userEvent.type(await within(canvasElement).findByRole('textbox', { name: 'Name of the new view' }), 'Urgent{Enter}');
    await waitFor(() => expect(currentState().message?.text).toBe('Saved the new view “Urgent”.'));
    await expect(args.onDone).toHaveBeenCalled();
  }
};
