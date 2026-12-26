import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { useRef, useState } from 'react';
import { expect, fn, screen, waitFor, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { setSingleKeys } from '@/lib/single-keys';
import { setColouredTypeIcons } from '@/lib/use-coloured-type-icons';
import { storeColouredTypeIcons } from '@/testing/coloured-type-icons';
import { storeSingleKeys } from '@/testing/single-keys';
import { AppSettingsPopup } from './app-settings-popup';

/** The popup open at a cog, as AppSettingsMenu shows it once its code has loaded. */
function Open({ align }: { align: 'start' | 'end' }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={trigger} icon={Settings} label="App settings" onClick={() => setOpen(!open)} />
      <AppSettingsPopup popup={{ open, onOpenChange: setOpen, trigger, highlight: null }} align={align} />
    </>
  );
}

const meta = {
  title: 'Molecules/AppSettingsPopup',
  component: AppSettingsPopup,
  parameters: { layout: 'padded', router: { url: '/items' } },
  argTypes: { align: { control: 'radio', options: ['start', 'end'] }, popup: { control: false } },
  args: { align: 'start', popup: { open: true, onOpenChange: fn(), trigger: { current: null }, highlight: null } },
  render: (args) => <Open align={args.align} />
} satisfies Meta<typeof AppSettingsPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The menu of the app settings: the theme first, as a radio group (the chosen one carries the check), then the switch for coloured type icons (the stored choice, on by default). */
export const Default: Story = {
  play: async () => {
    const group = await screen.findByRole('group', { name: 'Theme' });
    const options = within(group).getAllByRole('menuitemradio');
    await expect(options.map((o) => o.textContent)).toEqual(['Light', 'Dark', 'System']);
    await expect(options.filter((o) => o.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    await expect(screen.getByRole('menuitemcheckbox', { name: 'Coloured type icons' })).toBeVisible();
    await expect(screen.getByRole('menuitemcheckbox', { name: 'Single-key shortcuts' })).toBeChecked();
    await expect(screen.getByRole('menuitem', { name: 'Devices' })).toBeVisible();
    await expect(screen.getByRole('menuitem', { name: 'Keys and legend' })).toHaveAttribute('aria-keyshortcuts', '?');
  }
};

/** "Single-key shortcuts" turned off: the item is unchecked and "Keys and legend" shows no key. */
export const varSingleKeysOff: Story = {
  beforeEach: () => storeSingleKeys(false),
  play: async () => {
    setSingleKeys(false);
    const item = await screen.findByRole('menuitemcheckbox', { name: 'Single-key shortcuts' });
    await waitFor(() => expect(item).toHaveAttribute('aria-checked', 'false'));
    await expect(item).toHaveAccessibleDescription('Press one key, such as n or /, to act.');
    await expect(screen.getByRole('menuitem', { name: 'Keys and legend' })).not.toHaveAttribute('aria-keyshortcuts');
  }
};

/** "Coloured type icons" turned off: the item is unchecked. */
export const stateTypeIconsNeutral: Story = {
  beforeEach: () => storeColouredTypeIcons(false),
  play: async () => {
    // The choice sits in the storage all stories of a run share: set it again right before the check.
    setColouredTypeIcons(false);
    const item = await screen.findByRole('menuitemcheckbox', { name: 'Coloured type icons' });
    await waitFor(() => expect(item).toHaveAttribute('aria-checked', 'false'));
  }
};
