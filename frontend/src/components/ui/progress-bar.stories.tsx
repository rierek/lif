import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { ProgressBar } from './progress-bar';

const meta = {
  title: 'Atoms/ProgressBar',
  component: ProgressBar,
  parameters: { layout: 'padded' },
  args: { done: 3, total: 8, label: 'Children done' },
  // The bar fills its cell; the cell of a row is 4rem (`meter`) or 8.75rem (`bar`) wide.
  decorators: [
    (Story) => (
      <div className="w-16">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof ProgressBar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Done over total. The label is the accessible name. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const bar = within(canvasElement).getByRole('progressbar', { name: 'Children done' });
    await expect(bar).toHaveAttribute('max', '8');
    await expect(bar).toHaveAttribute('value', '3');
  }
};

/** The states: none done, all done (the fill stops at the total), no children (an empty bar), and dim for a done row. */
export const States: Story = {
  render: (args) => (
    <ul className="flex flex-col gap-2 text-text">
      <li><ProgressBar {...args} done={0} total={8} label="None done" /></li>
      <li><ProgressBar {...args} done={9} total={8} label="All done" /></li>
      <li><ProgressBar {...args} done={0} total={0} label="No children" /></li>
      <li><ProgressBar {...args} dim label="Dim" /></li>
    </ul>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('progressbar', { name: 'All done' })).toHaveAttribute('value', '8');
    await expect(canvas.getByRole('progressbar', { name: 'No children' })).toHaveAttribute('max', '1');
    await expect(canvas.getByRole('progressbar', { name: 'Dim' })).toHaveClass('text-text-dim');
  }
};
