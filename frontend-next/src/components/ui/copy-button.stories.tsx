import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { CopyButton } from './copy-button';

const meta = {
  title: 'Molecules/CopyButton',
  component: CopyButton,
  parameters: { layout: 'padded' },
  argTypes: { size: { control: 'radio', options: ['default', 'small'] } },
  args: { text: 'demo-f004', what: 'the id' }
} satisfies Meta<typeof CopyButton>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The id in monospace; its name says what a click copies. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole('button', { name: 'Copy the id demo-f004' });
    await expect(getComputedStyle(button.firstElementChild!).fontFamily).toMatch(/mono/i);
  }
};
