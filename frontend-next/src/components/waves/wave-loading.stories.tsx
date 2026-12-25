import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { WaveLoading } from './wave-loading';

const meta = {
  title: 'Molecules/WaveLoading',
  component: WaveLoading,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof WaveLoading>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing for a second, then the status. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('status')).toBeNull();
    await expect(await canvas.findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Loading waves');
  }
};
