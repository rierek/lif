import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { AppShell } from './app-shell';
import { BottomNavigation } from './bottom-navigation';
import { NavigationRail } from './navigation-rail';
import { PageFooter } from './page-footer';
import { PageHeader } from './page-header';
import { Sidebar } from './sidebar';
import { TopNavigation } from './top-navigation';

// The slots filled as the root route fills them; the page is a header with a story-only line.
const page = (
  <>
    <PageHeader title="Items" />
    <p className="text-text-muted">Story-only page content.</p>
  </>
);

const meta = {
  title: 'Layouts/AppShell',
  component: AppShell,
  // The navigation links need a router; the story is on the items page.
  parameters: { layout: 'fullscreen', router: { url: '/items' } },
  argTypes: { variant: { control: 'radio', options: ['desktop', 'tablet', 'phone'] } },
  args: {
    variant: 'desktop',
    navigation: <Sidebar />,
    topNavigation: <TopNavigation />,
    main: page,
    footer: <PageFooter />,
    bottomNavigation: <BottomNavigation />
  }
} satisfies Meta<typeof AppShell>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A desktop: the sidebar beside the page, the connection in the top bar. */
export const Default: Story = {
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('sidebar')).toBeVisible();
    await expect(canvas.queryByTestId('bottom-navigation')).toBeNull();
    await expect(canvas.getByRole('main')).toHaveTextContent('Story-only page content.');
    await expect(canvas.queryByRole('contentinfo')).toBeNull();
  }
};

/** A tablet: the rail beside the page; the top bar carries the brand and the theme choice. */
export const varTablet: Story = {
  globals: { viewport: { value: 'tablet' } },
  args: { variant: 'tablet', navigation: <NavigationRail />, topNavigation: <TopNavigation standalone /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('navigation-rail')).toBeVisible();
    await expect(canvas.queryByTestId('sidebar')).toBeNull();
    await expect(canvas.getByRole('banner')).toContainElement(canvas.getByRole('group', { name: 'Theme' }));
  }
};

/** A phone: no navigation beside the page, the bottom bar instead; every control of the top bar is a 44 px target. */
export const varPhone: Story = {
  globals: { viewport: { value: 'phone' } },
  args: { variant: 'phone', topNavigation: <TopNavigation standalone /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('bottom-navigation')).toBeVisible();
    await expect(canvas.queryByTestId('sidebar')).toBeNull();
    for (const option of within(canvas.getByRole('group', { name: 'Theme' })).getAllByRole('button')) {
      await expect(option.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  }
};
