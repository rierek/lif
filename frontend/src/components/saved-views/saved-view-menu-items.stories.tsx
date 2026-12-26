import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { startLiveStore } from '@/lib/live';
import { resetViews } from '@/testing/fake-client';
import { SavedViewMenuItems } from './saved-view-menu-items';
import { currentState, loadViews } from './store';

const meta = {
  title: 'Molecules/SavedViewMenuItems',
  component: SavedViewMenuItems,
  parameters: { layout: 'padded', router: { url: '/items' } },
  beforeEach: async () => {
    resetViews(['First', 'Second'].map((name) => ({ id: name.toLowerCase(), name, query: 'ready=1' })));
    await loadViews(true);
    // Without the live feed the connection counts as stale, and managing is off.
    return startLiveStore();
  },
  args: { id: 'first' },
  render: (args) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button appearance="outline">Entries</Button>} />
      <DropdownMenuContent align="start">
        <SavedViewMenuItems {...args} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
} satisfies Meta<typeof SavedViewMenuItems>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The first view has no "Move up"; a view that is not the home page can be set as it. */
export const interactionHome: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Entries' }));
    const body = within(document.body);
    await expect((await body.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['Rename', 'Move down', 'Set as home page', 'Delete']);
    await userEvent.click(body.getByRole('menuitem', { name: 'Set as home page' }));
    await waitFor(() => expect(currentState().home).toBe('first'));
    await expect(currentState().message?.text).toBe('The web UI now opens with “First”.');
    // The check of the story runs on a closed menu: a closing one still holds its focus guards.
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
  }
};
