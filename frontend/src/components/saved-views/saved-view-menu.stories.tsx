import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { startLiveStore } from '@/lib/live';
import { resetViews } from '@/testing/fake-client';
// Loaded with the story file, so the menu is there at once: a test must not wait for the transform.
import '@/components/data-table/data-table-menus';
import './saved-view-menu-items';
import { SavedViewMenu } from './saved-view-menu';
import { currentState, loadViews } from './store';

const meta = {
  title: 'Molecules/SavedViewMenu',
  component: SavedViewMenu,
  parameters: { layout: 'padded', router: { url: '/items' } },
  beforeEach: async () => {
    // Three views, the middle one the home page: every entry of the menu has its place.
    resetViews(
      ['First', 'Second', 'Third'].map((name) => ({ id: name.toLowerCase(), name, query: 'ready=1' })),
      { home: 'second' }
    );
    await loadViews(true);
    // Without the live feed the connection counts as stale, and managing is off.
    return startLiveStore();
  },
  args: { id: 'second', name: 'Second' }
} satisfies Meta<typeof SavedViewMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const open = async (canvasElement: HTMLElement) => {
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Actions for Second' }));
  return within(document.body);
};

/** The home view in the middle of the list: every entry. */
export const interactionEntries: Story = {
  play: async ({ canvasElement }) => {
    const body = await open(canvasElement);
    await body.findByRole('menuitem', { name: 'Rename' });
    await expect(body.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Rename', 'Move up', 'Move down', 'Remove as home page', 'Delete']);
  }
};

export const interactionDelete: Story = {
  play: async ({ canvasElement }) => {
    const body = await open(canvasElement);
    await userEvent.click(await body.findByRole('menuitem', { name: 'Delete' }));
    await waitFor(() => expect(currentState().message?.text).toBe('Deleted “Second”. The web UI now opens with Start.'));
    await expect(currentState().views?.map((v) => v.id)).not.toContain('second');
  }
};
