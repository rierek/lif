import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, screen, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { SearchPlacesPopup } from './search-places-popup';

/** The popup open at its button, as SearchPlacesMenu shows it once its code has loaded. */
function Open(args: Omit<React.ComponentProps<typeof SearchPlacesPopup>, 'popup'>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={trigger} onClick={() => setOpen(!open)}>
        Search in
      </Button>
      <SearchPlacesPopup popup={{ open, onOpenChange: setOpen, trigger, highlight: null }} {...args} />
    </>
  );
}

const meta = {
  title: 'Molecules/SearchPlacesPopup',
  component: SearchPlacesPopup,
  parameters: { layout: 'padded' },
  argTypes: { popup: { control: false } },
  args: { popup: undefined as never, places: [], onChange: fn() },
  render: ({ popup: _popup, ...args }) => <Open {...args} />
} satisfies Meta<typeof SearchPlacesPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The usual places are checked. */
export const Default: Story = {
  play: async () => {
    const group = within(await screen.findByRole('group', { name: 'Search in' }));
    await expect(group.getByRole('menuitemcheckbox', { name: 'Title and ID' })).toBeChecked();
    await expect(group.getByRole('menuitemcheckbox', { name: 'Description' })).toBeChecked();
    await expect(group.getByRole('menuitemcheckbox', { name: 'Tags and extra fields' })).not.toBeChecked();
  }
};
