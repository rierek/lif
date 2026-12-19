import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { useRef, useState } from 'react';
import { expect, fn, screen, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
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
  parameters: { layout: 'padded' },
  argTypes: { align: { control: 'radio', options: ['start', 'end'] }, popup: { control: false } },
  args: { align: 'start', popup: { open: true, onOpenChange: fn(), trigger: { current: null }, highlight: null } },
  render: (args) => <Open align={args.align} />
} satisfies Meta<typeof AppSettingsPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The menu of the app settings: the theme first, as a radio group; the chosen one carries the check. */
export const Default: Story = {
  play: async () => {
    const group = await screen.findByRole('group', { name: 'Theme' });
    const options = within(group).getAllByRole('menuitemradio');
    await expect(options.map((o) => o.textContent)).toEqual(['Light', 'Dark', 'System']);
    await expect(options.filter((o) => o.getAttribute('aria-checked') === 'true')).toHaveLength(1);
  }
};
