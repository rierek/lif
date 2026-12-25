import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startWorkflowStore } from '@/lib/workflow';
import { SavedViewList } from './saved-view-list';
import { SavedViewNav } from './saved-view-nav';
// Loaded with the story file, so a part that loads on demand is there at once: a test must not wait for the transform.
import './saved-view-flyout';

const list = (
  <SavedViewList
    views={[
      { id: 'ready', name: 'Ready', query: 'ready=1' },
      { id: 'roadmap', name: 'Roadmap', query: 'view=roadmap' }
    ]}
    home={null}
    currentId="ready"
    error={null}
    onRetry={() => {}}
  />
);

const meta = {
  title: 'Molecules/SavedViewNav',
  component: SavedViewNav,
  parameters: { layout: 'padded', router: { url: '/items' } },
  beforeEach: () => startWorkflowStore(client),
  args: { collapsed: false, current: true, children: list }
} satisfies Meta<typeof SavedViewNav>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const varCollapsed: Story = { args: { collapsed: true } };

export const interactionFlyout: Story = {
  args: { collapsed: true },
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByRole('button', { name: 'Views' });
    await userEvent.click(button);
    const panel = await within(document.body).findByRole('dialog', { name: 'Views' });
    await expect(await within(panel).findByRole('link', { name: 'Roadmap' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(within(document.body).queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  }
};
