import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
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
  args: { collapsed: false, onToggle: fn() },
  decorators: [
    (Story) => (
      <div id={NAVIGATION_ID} className="grid h-96 w-fit border border-border bg-shell">
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof Sidebar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** At desktop width, expanded: the brand mark and the toggle at the top, the places below, the app settings at the foot. */
export const Default: Story = {
  globals: { viewport: { value: 'desktop' } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    const sidebar = canvas.getByTestId('sidebar').getBoundingClientRect();
    await expect(Math.round(sidebar.width)).toBe(256);
    const settings = canvas.getByRole('button', { name: 'App settings' }).getBoundingClientRect();
    await expect(Math.round(sidebar.bottom - settings.bottom)).toBe(12);
    const toggle = canvas.getByRole('button', { name: 'Collapse navigation' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // The names are visible: no tooltip repeats them.
    await expect(toggle).not.toHaveAttribute('title');
    await expect(canvas.getByRole('button', { name: 'App settings' })).not.toHaveAttribute('title');
    await userEvent.click(toggle);
    await expect(args.onToggle).toHaveBeenCalledOnce();
  }
};

/** At tablet width, expanded (after the person expanded it). */
export const varTabletExpanded: Story = {
  globals: { viewport: { value: 'tablet' } },
  play: async ({ canvasElement }) => {
    await expect(Math.round(within(canvasElement).getByTestId('sidebar').getBoundingClientRect().width)).toBe(256);
  }
};

const collapsedPlay: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(Math.round(canvas.getByTestId('sidebar').getBoundingClientRect().width)).toBe(56);
  // The names stay the accessible names and the tooltips; only the glyphs are visible.
  await expect(canvas.getByRole('link', { name: 'Items' })).toHaveAttribute('title', 'Items');
  await expect(canvas.getByRole('button', { name: 'Expand navigation' })).toHaveAttribute('aria-expanded', 'false');
  await expect(canvas.getByRole('button', { name: 'App settings' })).toHaveAttribute('title', 'App settings');
};

/** At desktop width, collapsed: glyphs only in 56 px, each named by its tooltip. */
export const stateCollapsed: Story = {
  globals: { viewport: { value: 'desktop' } },
  args: { collapsed: true },
  play: collapsedPlay
};

/** At tablet width, collapsed (its default). */
export const stateCollapsedTablet: Story = {
  globals: { viewport: { value: 'tablet' } },
  args: { collapsed: true },
  play: collapsedPlay
};

/** The toggle collapses and expands the Sidebar: the brand mark, the toggle, every glyph and the cog keep their x and y (within 1 px). */
export const interactionGlyphsStay: Story = {
  render: function Toggling(args) {
    const [collapsed, setCollapsed] = useState(false);
    return (
      <Sidebar
        collapsed={collapsed}
        onToggle={() => {
          setCollapsed(!collapsed);
          args.onToggle();
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sidebar = canvas.getByTestId('sidebar');
    // The brand mark, the toggle, the links and the cog, each with its glyph.
    const anchors = () => [canvas.getByText('lif'), ...sidebar.querySelectorAll('button, a, svg')].map((el) => {
      const { x, y } = el.getBoundingClientRect();
      return { x, y };
    });
    await expect(Math.round(sidebar.getBoundingClientRect().width)).toBe(256);
    const expanded = anchors();
    // The brand mark, two buttons, five links, seven glyphs.
    await expect(expanded).toHaveLength(15);

    await userEvent.click(canvas.getByRole('button', { name: 'Collapse navigation' }));
    // The width change is a transition: wait for its end.
    await waitFor(() => expect(Math.round(sidebar.getBoundingClientRect().width)).toBe(56));
    const collapsed = anchors();
    for (const [i, a] of expanded.entries()) {
      await expect(Math.abs(collapsed[i].x - a.x)).toBeLessThanOrEqual(1);
      await expect(Math.abs(collapsed[i].y - a.y)).toBeLessThanOrEqual(1);
    }
    // The toggle is the same button: the keyboard keeps its place.
    await expect(canvas.getByRole('button', { name: 'Expand navigation' })).toHaveFocus();

    await userEvent.click(canvas.getByRole('button', { name: 'Expand navigation' }));
    await waitFor(() => expect(Math.round(sidebar.getBoundingClientRect().width)).toBe(256));
    const again = anchors();
    for (const [i, a] of expanded.entries()) {
      await expect(Math.abs(again[i].x - a.x)).toBeLessThanOrEqual(1);
      await expect(Math.abs(again[i].y - a.y)).toBeLessThanOrEqual(1);
    }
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
