import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Timestamp } from './timestamp';

const meta = {
  title: 'Atoms/Timestamp',
  component: Timestamp,
  parameters: { layout: 'padded' },
  args: { value: '2026-01-15T10:30:00Z' }
} satisfies Meta<typeof Timestamp>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Relative time as text, the machine-readable moment in `datetime`, the exact date and time in the tooltip. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const time = canvasElement.querySelector('time')!;
    await expect(time).toHaveAttribute('datetime', '2026-01-15T10:30:00Z');
    await expect(time.title).not.toBe('');
    await expect(within(canvasElement).getByText(time.textContent!)).toBe(time);
  }
};
