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

/** The message and the ways out. */
export const Variant_Actions: Story = {
  args: {
    message: 'No item matches the filters.',
    actions: <Button appearance="outline">Clear filters</Button>
  }
};
