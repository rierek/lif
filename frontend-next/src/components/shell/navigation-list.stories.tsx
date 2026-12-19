import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { DESTINATIONS } from './destinations';
import { NavigationList } from './navigation-list';

const meta = {
  title: 'Molecules/NavigationList',
  component: NavigationList,
  // The links need a router; the story is on the items page, so Items is the current place.
  parameters: { layout: 'padded', router: { url: '/items' } },
  argTypes: { density: { control: 'radio', options: ['row', 'rail', 'tab'] } },
  args: { destinations: DESTINATIONS, density: 'row' }
} satisfies Meta<typeof NavigationList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Names in a column (the sidebar); the current place is marked and every link is a 44 px target. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Main' });
    const link = within(nav).getByRole('link', { name: 'Items' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(link.querySelector('svg')).toBeNull();
  }
};

/** Glyph above a small name in a narrow column (the rail of a tablet). */
export const varRail: Story = {
  args: { density: 'rail' },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'Items' });
    await expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(56);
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
