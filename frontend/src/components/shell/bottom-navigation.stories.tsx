import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { BottomNavigation } from './bottom-navigation';

const meta = {
  title: 'Organisms/BottomNavigation',
  component: BottomNavigation,
  // The links need a router; the AppShell pins the bar to the bottom of a phone.
  parameters: { layout: 'fullscreen', router: { url: '/items' } }
} satisfies Meta<typeof BottomNavigation>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The places as tabs across the width, each at least 56 px high. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Items' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(56);
  }
};
