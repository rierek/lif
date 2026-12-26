import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { TypeGlyph } from '@/components/item/type-glyph';
import { readThemeChoice } from '@/components/theme-control/theme-store';
import { setColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { storeColouredTypeIcons } from '@/testing/coloured-type-icons';
import { workflow } from '@/testing/items';
import { AppSettingsMenu } from './app-settings-menu';
import { THEME } from './theme';

// The menu loads on the first press of the cog (useMenuTrigger): the first story to open it waits for its chunk.
const LAZY = { timeout: 10000 };

const meta = {
  title: 'Molecules/AppSettingsMenu',
  component: AppSettingsMenu,
  parameters: { layout: 'padded', router: { url: '/items' } },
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
    // The axe check runs after the play: the menu is closed by then, with its focus guards gone.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** The switch "Coloured type icons" recolours every type icon at once, and the choice is stored. */
export const interactionTypeIcons: Story = {
  beforeEach: () => storeColouredTypeIcons(true),
  render: (args) => (
    <div className="text-text">
      <AppSettingsMenu {...args} />
      <ul className="mt-2 flex gap-2" data-testid="glyphs">
        {workflow.types.map((e) => (
          <li key={e.name}>
            <TypeGlyph type={e.name} />
          </li>
        ))}
      </ul>
    </div>
  ),
  play: async ({ canvasElement }) => {
    setColouredTypeIcons(true);
    const text = getComputedStyle(within(canvasElement).getByTestId('glyphs')).color;
    const glyphs = () => [...canvasElement.querySelectorAll('[data-testid=type]')].map((g) => getComputedStyle(g).color);
    // Coloured: at least one type has a colour of its own.
    await waitFor(() => expect(glyphs().some((c) => c !== text)).toBe(true));
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'App settings' }));
    const item = await screen.findByRole('menuitemcheckbox', { name: 'Coloured type icons' }, LAZY);
    await waitFor(() => expect(item).toHaveAttribute('aria-checked', 'true'));
    await userEvent.click(item);
    await waitFor(() => expect(glyphs().every((c) => c === text)).toBe(true));
    // The click sets state: the check follows with the next render.
    await waitFor(() => expect(item).toHaveAttribute('aria-checked', 'false'));
    await expect(window.localStorage.getItem('lif.coloured-type-icons')).toBe('off');
    await userEvent.click(item);
    await waitFor(() => expect(glyphs().some((c) => c !== text)).toBe(true));
    await userEvent.keyboard('{Escape}');
    // Axe must not meet the closing menu: its focus guards are hidden and focusable until it is gone.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
