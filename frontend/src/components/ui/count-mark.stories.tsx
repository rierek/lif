import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { CountMark } from './count-mark';

const meta = {
  title: 'Atoms/CountMark',
  component: CountMark,
  parameters: { layout: 'padded' },
  argTypes: { placement: { control: 'radio', options: ['row', 'glyph', 'tab'] }, tone: { control: 'radio', options: ['danger', 'warning'] } },
  args: { count: 3 }
} satisfies Meta<typeof CountMark>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The number at the end of a row, in the danger tone. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-count-mark]')).toHaveAttribute('data-count-mark', '3');
  }
};

/** At the upper right of a glyph (the closed sidebar, a phone tab), and above 99. */
export const Variants: Story = {
  render: (args) => (
    <span className="relative ml-4 inline-flex pr-12">
      <CountMark {...args} placement="glyph" count={120} />
    </span>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-count-mark]')).toHaveAttribute('data-count-mark', '99+');
  }
};

/** The warning tone: there are only warnings. */
export const Appearance: Story = {
  args: { tone: 'warning' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-count-mark]')).toHaveClass('text-status-warning');
  }
};
