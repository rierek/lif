import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { client } from '@/lib/client';
import { startWorkflowStore } from '@/lib/workflow';
import { resetViews } from '@/testing/fake-client';
import { SavedViewSection } from './saved-view-section';
// Loaded with the story file, so a part that loads on demand is there at once: a test must not wait for the transform.
import '@/components/ui/alert';
import './saved-view-flyout';

const meta = {
  title: 'Organisms/SavedViewSection',
  component: SavedViewSection,
  parameters: { layout: 'padded', router: { url: '/items' } },
  beforeEach: () => {
    resetViews();
    return startWorkflowStore(client);
  },
  args: { collapsed: false }
} satisfies Meta<typeof SavedViewSection>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const varCollapsed: Story = { args: { collapsed: true } };

export const stateNoViews: Story = {
  beforeEach: () => resetViews([]),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('No views yet. Filter the list and choose “Save as new view…”.')).toBeVisible();
  }
};

export const stateNotReadable: Story = {
  beforeEach: () => resetViews([], { error: 'views.yml is malformed: not a regular file' }),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByRole('alert')).toHaveTextContent('The views could not be loaded: views.yml is malformed: not a regular file');
  }
};

export const interactionDigit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: 'Roadmap' });
    await userEvent.keyboard('2');
    await waitFor(() => expect(canvas.getByRole('link', { name: /^In progress(,|$)/ })).toHaveAttribute('aria-current', 'page'));
  }
};
