import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { TopNavigation } from './top-navigation';

const meta = {
  title: 'Organisms/TopNavigation',
  component: TopNavigation,
  parameters: { layout: 'padded' }
} satisfies Meta<typeof TopNavigation>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Beside a navigation column (desktop, tablet): the state of the live connection; the column carries the brand and the app settings. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('connection')).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'App settings' })).toBeNull();
    await expect(canvas.queryByText('lif')).toBeNull();
  }
};

/** Without a navigation column (a phone): the brand, the connection and the app settings. */
export const varStandalone: Story = {
  args: { standalone: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('lif')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'App settings' })).toBeVisible();
  }
};
