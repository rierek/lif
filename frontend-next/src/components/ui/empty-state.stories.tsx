import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from './button';
import { EmptyState } from './empty-state';

const meta = {
  title: 'Molecules/EmptyState',
  component: EmptyState,
  parameters: { layout: 'padded' },
  args: { message: 'No items yet. Create one with lif create.' }
} satisfies Meta<typeof EmptyState>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Only the message: nothing to do here. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull();
  }
};

/** A headline above the message, with one way out. */
export const varTitle: Story = {
  args: { title: 'No items found', message: 'Nothing in 723 items matches “drawer”.', actions: <Button appearance="outline">Clear search</Button> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('heading', { level: 2, name: 'No items found' })).toBeInTheDocument();
    await expect(within(canvasElement).getByRole('heading', { level: 2 })).toHaveStyle({ fontSize: '18px', fontWeight: '600' });
  }
};

/** The message and the ways out. */
export const varActions: Story = {
  args: {
    message: 'No item matches the filters.',
    actions: <Button appearance="outline">Clear filters</Button>
  }
};
