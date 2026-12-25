import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Announce } from './announce';

const meta = {
  title: 'Atoms/Announce',
  component: Announce,
  parameters: { layout: 'padded' },
  args: { children: '2 selected' }
} satisfies Meta<typeof Announce>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A live region that holds a state for a screen reader; nothing shows. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent('2 selected');
  }
};
