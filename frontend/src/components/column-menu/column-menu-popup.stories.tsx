import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { ColumnMenuPopup, type ColumnEntries } from './column-menu-popup';

const moved = fn();

/** The popup open at a head, as ColumnMenu shows it once its code has loaded. */
function Open({ entries }: { entries: () => ColumnEntries }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={trigger} onClick={() => setOpen(!open)}>
        Column
      </Button>
      <ColumnMenuPopup popup={{ open, onOpenChange: setOpen, trigger, highlight: null }} entries={entries} />
    </>
  );
}

const meta = {
  title: 'Molecules/ColumnMenuPopup',
  component: ColumnMenuPopup,
  parameters: { layout: 'padded' },
  argTypes: { popup: { control: false } },
  args: { popup: undefined as never, entries: () => ({ move: { right: moved }, hide: { run: fn() } }) },
  render: ({ entries }) => <Open entries={entries} />
} satisfies Meta<typeof ColumnMenuPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The first column: "Move left" is off, a pick closes the menu. */
export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole('menuitem', { name: 'Move left' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Move right' }));
    await expect(moved).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
