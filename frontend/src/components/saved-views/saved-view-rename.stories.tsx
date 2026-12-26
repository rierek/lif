import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { startLiveStore } from '@/lib/live';
import { resetViews } from '@/testing/fake-client';
import { SavedViewRename } from './saved-view-rename';
import { currentState, loadViews } from './store';

const meta = {
  title: 'Molecules/SavedViewRename',
  component: SavedViewRename,
  parameters: { layout: 'padded', router: { url: '/items' } },
  beforeEach: async () => {
    resetViews();
    await loadViews(true);
    // Without the live feed the connection counts as stale, and managing is off.
    return startLiveStore();
  },
  args: { id: 'ready', stacked: false }
} satisfies Meta<typeof SavedViewRename>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The name box of a rename in the sidebar: the old name selected, Enter saves. */
export const Default: Story = {};

/** In the phone sheet "Save" and "Cancel" stand under the box. */
export const varStacked: Story = { args: { stacked: true }, globals: { viewport: { value: 'phone' } } };

export const interactionRename: Story = {
  play: async ({ canvasElement }) => {
    const box = await within(canvasElement).findByRole('textbox', { name: 'New name of “Ready”' });
    // The box holds the old name selected: typing replaces it (`type` would click first and take the selection away).
    await expect(box).toHaveFocus();
    await userEvent.keyboard('roadmap{Enter}');
    await expect(await within(canvasElement).findByRole('alert')).toHaveTextContent('A view named “Roadmap” exists. Choose another name.');
    await userEvent.clear(box);
    await userEvent.type(box, 'Up next{Enter}');
    await waitFor(() => expect(currentState().views?.[0]?.name).toBe('Up next'));
  }
};
