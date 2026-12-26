import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, screen, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { boardGroup } from '@/testing/board';
import { GroupMenuPopup } from './group-menu-popup';

/** The popup open at its button, as GroupMenu shows it once its code has loaded. */
function Open(args: Omit<React.ComponentProps<typeof GroupMenuPopup>, 'popup'>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={trigger} onClick={() => setOpen(!open)}>
        Group
      </Button>
      <GroupMenuPopup popup={{ open, onOpenChange: setOpen, trigger, highlight: null }} {...args} />
    </>
  );
}

const meta = {
  title: 'Molecules/GroupMenuPopup',
  component: GroupMenuPopup,
  parameters: { layout: 'padded' },
  argTypes: { popup: { control: false } },
  args: {
    popup: undefined as never,
    group: boardGroup.epic,
    options: [
      { value: '', label: 'None' },
      { value: boardGroup.epic, label: 'Epic' }
    ],
    lanes: { options: [{ key: 'e1', label: 'Board view', count: 21 }], picked: [] },
    onGroup: fn(),
    onPick: fn()
  },
  render: ({ popup: _popup, ...args }) => <Open {...args} />
} satisfies Meta<typeof GroupMenuPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A grouped board: the values of "Group by", then its lanes. */
export const Default: Story = {
  play: async () => {
    const lanes = within(await screen.findByRole('group', { name: 'Lanes' }));
    await expect(lanes.getByRole('menuitemcheckbox', { name: 'All lanes' })).toBeChecked();
    await expect(screen.getByRole('menuitemradio', { name: 'Epic' })).toBeChecked();
  }
};
