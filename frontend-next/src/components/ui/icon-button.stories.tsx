import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { expect, within } from 'storybook/test';
import { IconButton } from './icon-button';

const meta = {
  title: 'Atoms/IconButton',
  component: IconButton,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  args: { label: 'Settings', children: <Settings aria-hidden className="size-4" /> }
} satisfies Meta<typeof IconButton>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A square icon button. The label is the accessible name. */
export const Ready: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Settings' })).toBeEnabled();
  }
};

/** Under a coarse pointer the button is at least 44 px high. */
export const Coarse: Story = {
  beforeEach: () => {
    document.documentElement.dataset.pointer = 'coarse';
    return () => delete document.documentElement.dataset.pointer;
  },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Settings' });
    await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
};
