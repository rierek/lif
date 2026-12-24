import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { NAVIGATION_KEY, useNavigationCollapsed } from '@/lib/use-navigation-collapsed';
import { AppShell } from './app-shell';
import { BottomNavigation } from './bottom-navigation';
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
const toggle = fn();
const sidebarWidth = (canvasElement: HTMLElement) => Math.round(within(canvasElement).getByTestId('sidebar').getBoundingClientRect().width);

const meta = {
  title: 'Layouts/AppShell',
  component: AppShell,
  // The navigation links need a router; the story is on the items page.
  parameters: { layout: 'fullscreen', router: { url: '/items' } },
  argTypes: { variant: { control: 'radio', options: ['desktop', 'tablet', 'phone'] } },
  args: {
    variant: 'desktop',
    navigation: <Sidebar onToggle={toggle} />,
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
    await expect(sidebarWidth(canvasElement)).toBe(224);
    await expect(canvas.getByRole('complementary')).toHaveAttribute('id', 'app-navigation');
    await expect(canvas.queryByTestId('bottom-navigation')).toBeNull();
    await expect(canvas.getByRole('main')).toHaveTextContent('Story-only page content.');
    await expect(canvas.queryByRole('contentinfo')).toBeNull();
  }
};

/** A desktop with the navigation collapsed: the Sidebar shows glyphs only in 56 px, the page takes the freed width. */
export const varDesktopCollapsed: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { navigation: <Sidebar collapsed onToggle={toggle} /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(sidebarWidth(canvasElement)).toBe(56);
  }
};

/** A tablet: the collapsed Sidebar beside the page (its default); it carries the brand mark and the app settings. */
export const varTablet: Story = {
  globals: { viewport: { value: 'tablet' } },
  args: { variant: 'tablet', navigation: <Sidebar collapsed onToggle={toggle} /> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(sidebarWidth(canvasElement)).toBe(56);
    await expect(canvas.getByRole('complementary')).toContainElement(canvas.getByRole('button', { name: 'App settings' }));
  }
};

/** A tablet with the navigation expanded: the Sidebar with names in 224 px. */
export const varTabletExpanded: Story = {
  globals: { viewport: { value: 'tablet' } },
  args: { variant: 'tablet' },
  play: async ({ canvasElement }) => {
    await expect(sidebarWidth(canvasElement)).toBe(224);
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
    await expect(canvas.getByRole('button', { name: 'App settings' }).getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
};

/** A phone with nothing to choose between (one place): no bottom bar, and the page keeps the room the bar would take. */
export const varPhoneNoBottomBar: Story = {
  globals: { viewport: { value: 'phone' } },
  args: { variant: 'phone', topNavigation: <TopNavigation standalone />, bottomNavigation: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('bottom-navigation')).toBeNull();
    await expect(canvas.getByRole('banner')).toBeVisible();
    await expect(getComputedStyle(canvas.getByRole('main').parentElement!).paddingBottom).toBe('0px');
  }
};

// The shell as the root route wires it, and a story-only way for the play to remount it (a `remount` event on the window).
function Wired() {
  const navigation = useNavigationCollapsed('desktop');
  return (
    <AppShell
      variant="desktop"
      navigation={<Sidebar collapsed={navigation.collapsed} onToggle={navigation.toggle} />}
      topNavigation={<TopNavigation />}
      main={page}
    />
  );
}
function Remountable() {
  const [mount, setMount] = useState(0);
  useEffect(() => {
    const again = () => setMount((n) => n + 1);
    window.addEventListener('remount', again);
    return () => window.removeEventListener('remount', again);
  }, []);
  return <Wired key={mount} />;
}

/** The toggle collapses the Sidebar and keeps the focus (the same button), and the stored choice survives a remount of the shell. */
export const interactionCollapse: Story = {
  globals: { viewport: { value: 'desktop' } },
  render: () => <Remountable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Collapse navigation' }));
    await waitFor(() => expect(sidebarWidth(canvasElement)).toBe(56));
    await expect(canvas.getByRole('button', { name: 'Expand navigation' })).toHaveFocus();
    await expect(localStorage.getItem(NAVIGATION_KEY)).toBe('collapsed');
    // A remount starts the hook afresh: it reads the choice from the storage.
    window.dispatchEvent(new Event('remount'));
    await waitFor(() => expect(canvas.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'true'));
    await expect(canvas.getByRole('button', { name: 'Expand navigation' })).toHaveAttribute('aria-expanded', 'false');
  }
};
