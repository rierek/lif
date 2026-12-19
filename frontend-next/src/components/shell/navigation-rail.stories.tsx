import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { NavigationRail } from './navigation-rail';

const meta = {
  title: 'Organisms/NavigationRail',
  component: NavigationRail,
  // The links need a router; the frame is the rail column of the AppShell on a tablet.
  parameters: { layout: 'padded', router: { url: '/items' } },
  decorators: [
    (Story) => (
      <div className="grid h-96 w-20 border border-border bg-shell px-2 py-3 text-center">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof NavigationRail>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The brand and the places as glyphs with small names in a narrow column. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Items' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link.querySelector('svg')).not.toBeNull();
  }
};
