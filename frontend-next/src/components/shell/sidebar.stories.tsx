import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Sidebar } from './sidebar';

const meta = {
  title: 'Organisms/Sidebar',
  component: Sidebar,
  // The links need a router; the AppShell gives the sidebar the window height, the frame here a fixed one.
  parameters: { layout: 'padded', router: { url: '/items' } },
  decorators: [
    (Story) => (
      <div className="grid h-96 w-56 border border-border bg-shell p-3">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof Sidebar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The brand and the places at the top, the theme choice at the foot. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    const sidebar = canvas.getByTestId('sidebar').getBoundingClientRect();
    const theme = canvas.getByRole('group', { name: 'Theme' }).getBoundingClientRect();
    await expect(Math.round(sidebar.bottom - theme.bottom)).toBe(0);
    await expect(theme.width).toBeLessThan(sidebar.width);
  }
};
