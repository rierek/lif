import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { items } from '@/testing/items';
import { IdText } from './id-text';

const meta = {
  title: 'Atoms/IdText',
  component: IdText,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { id: items[0].id }
} satisfies Meta<typeof IdText>;
export default meta;

type Story = StoryObj<typeof meta>;

/** An item ID in the code font. */
export const Ready: Story = {
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByText(args.id)).toBeInTheDocument();
  }
};
