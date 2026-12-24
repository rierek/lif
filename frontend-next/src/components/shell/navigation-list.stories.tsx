import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';

const meta = {
  title: 'Molecules/NavigationList',
  component: NavigationList,
  // The links need a router; the story is on the items page, so Items is the current place.
  parameters: { layout: 'padded', router: { url: '/items' } },
  argTypes: { density: { control: 'radio', options: ['row', 'tab'] } },
  args: { destinations: DESTINATIONS, density: 'row' }
} satisfies Meta<typeof NavigationList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Glyph and name in a column (the Sidebar); the current place is marked and every link is a 44 px target. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Main' });
    const link = within(nav).getByRole('link', { name: 'Items' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  }
};

/** Glyph above a small name, the tabs sharing the width (the bottom bar of a phone). */
export const varTab: Story = {
  args: { density: 'tab' },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Main' });
    const links = within(nav).getAllByRole('link');
    for (const link of links) await expect(Math.round(link.getBoundingClientRect().width)).toBe(Math.round(nav.getBoundingClientRect().width / DESTINATIONS.length));
  }
};

/** The names fade out; each link keeps its name as accessible name and tooltip, and the glyph stays where it was. */
export const stateCollapsed: Story = {
  args: { collapsed: true },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Items' });
    await expect(link).toHaveAttribute('title', 'Items');
    await expect(link.querySelector('span')).toHaveClass('opacity-0');
  }
};
