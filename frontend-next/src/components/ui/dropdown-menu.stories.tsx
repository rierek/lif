import type { Meta, StoryObj } from '@storybook/react-vite';
import { Copy, EllipsisVertical, Pencil, Settings, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from './button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from './dropdown-menu';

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

/** Settings that are on or off (the roadmap's gear): a click flips one and the menu stays open. */
export const varSettings: Story = {
  render: function Settings_() {
    const [hide, setHide] = useState(false);
    const [fold, setFold] = useState(true);
    return (
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button icon={Settings} label="Settings" />} />
          <DropdownMenuContent>
            <DropdownMenuCheckboxItem checked={hide} onCheckedChange={setHide}>
              Hide done
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={fold} onCheckedChange={setFold}>
              Fold completed runs
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Settings' }));
    const hide = await screen.findByRole('menuitemcheckbox', { name: 'Hide done' });
    await expect(hide).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(hide);
    await expect(hide).toHaveAttribute('aria-checked', 'true');
    await expect(screen.getByRole('menuitemcheckbox', { name: 'Fold completed runs' })).toHaveAttribute('aria-checked', 'true');
  }
};

/** One choice of several (the theme of the app settings): the chosen value carries the check, the menu stays open on a pick. */
export const varChoice: Story = {
  render: function Choice() {
    const [value, setValue] = useState('system');
    return (
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button icon={Settings} label="App settings" />} />
          <DropdownMenuContent>
            <DropdownMenuRadioGroup label="Theme" value={value} onValueChange={setValue}>
              <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'App settings' }));
    const group = await screen.findByRole('group', { name: 'Theme' });
    await expect(within(group).getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(group).getByRole('menuitemradio', { name: 'Dark' }));
    await expect(within(group).getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
    await expect(within(group).getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'false');
    await userEvent.keyboard('{Escape}');
  }
};

/** Arrow keys walk the items, Enter runs one and closes the menu. */
export const interactionKeyboard: Story = {
  play: async ({ canvasElement }) => {
    within(canvasElement).getByRole('button', { name: 'Actions' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await screen.findByRole('menu');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(run).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
