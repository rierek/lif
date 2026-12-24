import type { Meta, StoryObj } from '@storybook/react-vite';
import { Bookmark } from 'lucide-react';
import { useRef, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { SavedViewFlyout, type SavedViewFlyoutProps } from './saved-view-flyout';

function Beside({ onOpenChange, children }: SavedViewFlyoutProps) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={anchor} icon={Bookmark} label="Views" onClick={() => setOpen((now) => !now)} />
      <SavedViewFlyout
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          onOpenChange(next);
        }}
        anchor={anchor}
      >
        {children}
      </SavedViewFlyout>
    </>
  );
}

const meta = {
  title: 'Molecules/SavedViewFlyout',
  component: SavedViewFlyout,
  parameters: { layout: 'padded' },
  args: { open: true, onOpenChange: fn(), anchor: { current: null }, children: <Text variant="body">The list of the views</Text> },
  render: (args) => <Beside {...args} />
} satisfies Meta<typeof SavedViewFlyout>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const interactionEscape: Story = {
  play: async ({ args }) => {
    await expect(await within(document.body).findByRole('dialog', { name: 'Views' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  }
};
