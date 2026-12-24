import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { LoadFailed } from './load-failed';

const meta = {
  title: 'Molecules/LoadFailed',
  component: LoadFailed,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof LoadFailed>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One line about the part that did not arrive, and "Reload". */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole('alert');
    await expect(alert).toHaveTextContent('A part of the page could not be loaded.');
    await expect(within(alert).getByRole('button', { name: 'Reload' })).toBeVisible();
  }
};
