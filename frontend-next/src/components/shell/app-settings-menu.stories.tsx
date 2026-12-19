import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { readThemeChoice } from '@/components/theme-control/theme-store';
import { AppSettingsMenu } from './app-settings-menu';
import { THEME } from './theme';

// The menu loads on the first press of the cog (useMenuTrigger): the first story to open it waits for its chunk.
const LAZY = { timeout: 10000 };

const meta = {
  title: 'Molecules/AppSettingsMenu',
  component: AppSettingsMenu,
  parameters: { layout: 'padded' },
  argTypes: { align: { control: 'radio', options: ['start', 'end'] } },
  // The story picks a theme: it puts the stored choice back afterwards, so the theme of Storybook stays.
  beforeEach: () => {
    const before = localStorage.getItem(THEME.storageKey);
    return () => {
      if (before === null) localStorage.removeItem(THEME.storageKey);
      else localStorage.setItem(THEME.storageKey, before);
    };
  }
} satisfies Meta<typeof AppSettingsMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The cog named "App settings"; it opens the menu of the app settings, the theme first. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'App settings' })).toHaveAttribute('aria-haspopup', 'menu');
  }
};

/** In the Sidebar: a row of the icon column with the name beside the cog; it fades when `collapsed`, the accessible name stays. */
export const varSidebarRow: Story = {
  args: { collapsed: false },
  play: async ({ canvasElement }) => {
    const cog = within(canvasElement).getByRole('button', { name: 'App settings' });
    await expect(cog).toHaveTextContent('App settings');
    await expect(cog.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  }
};

/** Light, Dark or System: the chosen one carries the check; a pick stores the choice and the menu stays open. */
export const interactionTheme: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'App settings' }));
    const group = await screen.findByRole('group', { name: 'Theme' }, LAZY);
    const options = within(group).getAllByRole('menuitemradio');
    await expect(options.map((o) => o.textContent)).toEqual(['Light', 'Dark', 'System']);
    await expect(options.filter((o) => o.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    const next = readThemeChoice(THEME.storageKey) === 'dark' ? 'Light' : 'Dark';
    await userEvent.click(within(group).getByRole('menuitemradio', { name: next }));
    await waitFor(() => expect(readThemeChoice(THEME.storageKey)).toBe(next.toLowerCase()));
    await expect(within(group).getByRole('menuitemradio', { name: next })).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{Escape}');
  }
};
