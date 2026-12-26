import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LoadingNote } from './loading-note';

const meta = {
  title: 'Molecules/LoadingNote',
  component: LoadingNote,
  parameters: { layout: 'padded' },
  args: { what: 'the board' }
} satisfies Meta<typeof LoadingNote>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Nothing for a second, then the status that names what loads. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('status')).toBeNull();
    await expect(await canvas.findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Loading the board');
  }
};
