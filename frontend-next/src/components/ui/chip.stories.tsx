import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Chip } from './chip';

const meta = {
  title: 'Molecules/Chip',
  component: Chip,
  parameters: { layout: 'padded' },
  args: { label: 'In', value: 'Release 0.22', removeLabel: 'Clear scope', onRemove: fn() }
} satisfies Meta<typeof Chip>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One narrowing of the view with its remove button. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Clear scope' }));
    await expect(args.onRemove).toHaveBeenCalledOnce();
  }
};
