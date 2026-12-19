import type { Meta, StoryObj } from '@storybook/react-vite';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Sidebar } from './sidebar';

// The menu loads on the first press of the cog (useMenuTrigger): the first story to open it waits for its chunk.
const LAZY = { timeout: 10000 };

const meta = {
  title: 'Organisms/Sidebar',
  component: Sidebar,
  // The links need a router; the frame stands for the navigation column the toggle controls (its id). The AppShell gives the sidebar the window height, the frame here a fixed one.
  parameters: { layout: 'padded', router: { url: '/items' } },
  args: { onToggle: fn() },
  decorators: [
    (Story) => (
      <div id={NAVIGATION_ID} className="grid h-96 w-56 border border-border bg-shell p-3">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof Sidebar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The brand and the toggle at the top, the places below, the app settings at the foot. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    const sidebar = canvas.getByTestId('sidebar').getBoundingClientRect();
    const settings = canvas.getByRole('button', { name: 'App settings' }).getBoundingClientRect();
    await expect(Math.round(sidebar.bottom - settings.bottom)).toBe(0);
    const toggle = canvas.getByRole('button', { name: 'Collapse navigation' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(Math.round(toggle.getBoundingClientRect().top - sidebar.top)).toBeLessThan(8);
    await userEvent.click(toggle);
    await expect(args.onToggle).toHaveBeenCalledOnce();
  }
};

/** The cog at the foot opens the app settings; the theme is their first entry. */
export const interactionSettings: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'App settings' }));
    await expect(await screen.findByRole('group', { name: 'Theme' }, LAZY)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Theme' })).toBeNull());
    await expect(within(canvasElement).getByRole('button', { name: 'App settings' })).toHaveFocus();
  }
};
