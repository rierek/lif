import type { Meta, StoryObj } from '@storybook/react-vite';
import { NAVIGATION_ID } from '@/lib/use-navigation-collapsed';
import { expect, fn, userEvent, within } from 'storybook/test';
import { NavigationRail } from './navigation-rail';

const meta = {
  title: 'Organisms/NavigationRail',
  component: NavigationRail,
  // The links need a router; the frame (with the id the toggle controls) is the narrow navigation column of the AppShell.
  parameters: { layout: 'padded', router: { url: '/items' } },
  args: { onToggle: fn() },
  decorators: [
    (Story) => (
      <div id={NAVIGATION_ID} className="grid h-96 w-20 border border-border bg-shell px-2 py-3 text-center">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof NavigationRail>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The brand and the toggle at the top, the places as glyphs with small names, the app settings at the foot. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', { name: 'Items' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link.querySelector('svg')).not.toBeNull();
    const rail = canvas.getByTestId('navigation-rail').getBoundingClientRect();
    const settings = canvas.getByRole('button', { name: 'App settings' }).getBoundingClientRect();
    await expect(Math.round(rail.bottom - settings.bottom)).toBe(0);
    const toggle = canvas.getByRole('button', { name: 'Expand navigation' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    await expect(args.onToggle).toHaveBeenCalledOnce();
  }
};
