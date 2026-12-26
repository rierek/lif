import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { PageHeader } from './page-header';

const meta = {
  title: 'Layouts/PageHeader',
  component: PageHeader,
  parameters: { layout: 'padded' },
  args: { title: 'Items' }
} satisfies Meta<typeof PageHeader>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The title of the page as its `h1`, in the heading text role. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const title = within(canvasElement).getByRole('heading', { level: 1, name: 'Items' });
    await expect(title).toBeVisible();
    await expect(getComputedStyle(title).fontWeight).toBe('600');
  }
};

/** The title and an action for the whole page at the end of the line. */
export const varActions: Story = {
  args: { title: 'Roadmap', actions: <Button appearance="outline">Sample action</Button> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole('heading', { level: 1 }).getBoundingClientRect();
    const action = canvas.getByRole('button', { name: 'Sample action' }).getBoundingClientRect();
    await expect(action.left).toBeGreaterThan(title.right);
  }
};
