import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startWorkflowStore } from '@/lib/workflow';
import { SavedViewList } from './saved-view-list';
// Loaded with the story file, so a part that loads on demand is there at once: a test must not wait for the transform.
import '@/components/ui/alert';

const VIEWS = [
  { id: 'ready', name: 'Ready', query: 'ready=1' },
  { id: 'doing', name: 'In progress', query: 'f.status=in-progress' },
  { id: 'roadmap', name: 'Roadmap', query: 'view=roadmap' },
  { id: 'web', name: 'Web bugs of the release line, newest first', query: 'f.type=bug&f.tags=web&sort=-createdAt' }
];

const meta = {
  title: 'Molecules/SavedViewList',
  component: SavedViewList,
  parameters: { layout: 'padded', router: { url: '/items' } },
  beforeEach: () => startWorkflowStore(client),
  args: { views: VIEWS, home: 'doing', currentId: 'doing', error: null, onRetry: fn(), onOpen: fn() }
} satisfies Meta<typeof SavedViewList>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const varWithItems: Story = { args: { withItems: true, currentId: null } };

export const stateLoading: Story = { args: { views: null } };

export const stateNoViews: Story = { args: { views: [] } };

export const stateNotReadable: Story = { args: { views: null, error: 'views.yml is malformed: more than one YAML document' } };

export const interactionRetry: Story = {
  args: { views: null, error: 'views.yml is malformed: more than one YAML document' },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Try again' }));
    await expect(args.onRetry).toHaveBeenCalledOnce();
  }
};
