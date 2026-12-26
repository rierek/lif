import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { WaveLegend } from './wave-legend';

const meta = {
  title: 'Molecules/WaveLegend',
  component: WaveLegend,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof WaveLegend>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The marks of the board, each beside its meaning. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Red frame and dashed red line: these items block each other.')).toBeVisible();
    // Drawing and removing are found by mouse, touch and keys.
    await expect(canvas.getByText(/Mouse: drag the ring .* Touch: .* Keys: b\./)).toBeVisible();
    await expect(canvas.getByText(/Mouse or touch: click or tap an arrow, then Remove\. Keys:/)).toBeVisible();
  }
};

/** A phone shows the waves as a list: the badge, the blocked mark and the grey row, and no frames or lines. */
export const varList: Story = {
  args: { list: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('It waits for an unfinished item.')).toBeVisible();
    await expect(canvas.queryByText(/frame|line/)).toBeNull();
  }
};
