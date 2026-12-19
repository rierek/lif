import type { Meta, StoryObj } from '@storybook/react-vite';
import { Copy, EllipsisVertical, Pencil, Settings, Trash2 } from 'lucide-react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from './button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from './dropdown-menu';

const run = fn();

const meta = {
  title: 'Molecules/DropdownMenu',
  component: DropdownMenu,
  parameters: { layout: 'padded' },
  render: () => (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button icon={EllipsisVertical} label="Actions" appearance="outline" />} />
        <DropdownMenuContent>
          <DropdownMenuItem glyph={Settings} onClick={run}>
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem glyph={Pencil} onClick={run}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem glyph={Copy} onClick={run}>
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem glyph={Trash2} appearance="danger" onClick={run}>
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
} satisfies Meta<typeof DropdownMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The look of the owner's reference: a framed kebab trigger, icon and label per item, a divider, a danger item. These items are look only. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Actions' }));
    await expect(await screen.findByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-appearance', 'danger');
  }
};

/** Arrow keys walk the items, Enter runs one and closes the menu. */
export const Interaction_Keyboard: Story = {
  play: async ({ canvasElement }) => {
    within(canvasElement).getByRole('button', { name: 'Actions' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await screen.findByRole('menu');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(run).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
