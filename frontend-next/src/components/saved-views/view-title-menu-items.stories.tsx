import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { startLiveStore } from '@/lib/live';
import { resetViews } from '@/testing/fake-client';
import { currentState, loadViews, publish } from './store';
import { ViewTitleMenuItems } from './view-title-menu-items';

const meta = {
  title: 'Molecules/ViewTitleMenuItems',
  component: ViewTitleMenuItems,
  parameters: { layout: 'padded', router: { url: `/items?view=${encodeURIComponent('ready=1&saved=first')}` } },
  beforeEach: async () => {
    publish({ views: null });
    resetViews([{ id: 'first', name: 'First', query: 'ready=1' }]);
    await loadViews(true);
    // Without the live feed the connection counts as stale, and saving is off.
    return startLiveStore();
  },
  args: { onName: fn(), onProblem: fn(), onFocusEntry: fn() },
  render: (args) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button appearance="outline">Entries</Button>} />
      <DropdownMenuContent align="start">
        <ViewTitleMenuItems {...args} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
} satisfies Meta<typeof ViewTitleMenuItems>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const interactionHome: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Entries' }));
    const body = within(document.body);
    await userEvent.click(await body.findByRole('menuitem', { name: 'Set as home page' }));
    await waitFor(() => expect(currentState().home).toBe('first'));
    await waitFor(() => expect(body.queryByRole('menu')).toBeNull());
  }
};
