import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Alert } from './alert';

const meta = {
  title: 'Molecules/Alert',
  component: Alert,
  parameters: { layout: 'padded' },
  args: { children: 'invalid search query: unexpected end of input' }
} satisfies Meta<typeof Alert>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A failure message, announced as it appears. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(String(args.children));
  }
};
