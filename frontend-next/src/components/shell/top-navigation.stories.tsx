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

/** On a desktop: the state of the live connection; the sidebar carries the brand and the theme choice. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('connection')).toBeVisible();
    await expect(canvas.queryByRole('group', { name: 'Theme' })).toBeNull();
    await expect(canvas.queryByText('lif')).toBeNull();
  }
};

/** Without a sidebar (tablet, phone): the brand, the connection and the theme choice. */
export const varStandalone: Story = {
  args: { standalone: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('lif')).toBeVisible();
    await expect(canvas.getByRole('group', { name: 'Theme' })).toBeVisible();
  }
};
