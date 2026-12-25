import type { Meta, StoryObj } from '@storybook/react-vite';
import { Copy, EllipsisVertical, Pencil, Settings, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from './button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub
} from './dropdown-menu';

const run = fn();

// The menu code loads cold on the first open of a run: the first find waits longer than the default 1 s.
const LAZY = { timeout: 10000 };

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
    await expect(await screen.findByRole('menuitem', { name: 'Delete' }, LAZY)).toHaveAttribute('data-appearance', 'danger');
  }
};

/** Named groups of settings split by a line, as the view settings cog shows them; a setting that cannot change recedes by colour. */
export const varGroups: Story = {
  render: () => (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button icon={Settings} label="View settings" />} />
        <DropdownMenuContent>
          <DropdownMenuGroup label="Columns">
            <DropdownMenuCheckboxItem checked onCheckedChange={run} disabled>
              Title
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem checked={false} onCheckedChange={run}>
              Tags
            </DropdownMenuCheckboxItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup label="Options">
            <DropdownMenuCheckboxItem checked onCheckedChange={run}>
              Fold completed runs
            </DropdownMenuCheckboxItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'View settings' }));
    const columns = within(await screen.findByRole('group', { name: 'Columns' }, LAZY));
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Title' })).toHaveAttribute('aria-disabled', 'true');
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Tags' })).toHaveAttribute('aria-checked', 'false');
    await expect(within(screen.getByRole('group', { name: 'Options' })).getByRole('menuitemcheckbox', { name: 'Fold completed runs' })).toBeInTheDocument();
    await expect(screen.getByRole('separator')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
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
    const hide = await screen.findByRole('menuitemcheckbox', { name: 'Hide done' }, LAZY);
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
    const group = await screen.findByRole('group', { name: 'Theme' }, LAZY);
    await expect(within(group).getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(group).getByRole('menuitemradio', { name: 'Dark' }));
    // The pick sets state: the checks follow with the next render.
    await waitFor(() => expect(within(group).getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true'));
    await expect(within(group).getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'false');
    await userEvent.keyboard('{Escape}');
    // The axe check runs after the play: the menu is closed by then, with its focus guards gone.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** A row with a menu of its own (Copy in the item menu): the right arrow opens it, its rows print the key that does the same. */
export const varSubmenu: Story = {
  render: () => (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button icon={EllipsisVertical} label="Actions" />} />
        <DropdownMenuContent>
          <DropdownMenuSub glyph={Copy} label="Copy">
            <DropdownMenuItem keyHint="y i" onClick={run}>
              Copy ID and title
            </DropdownMenuItem>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  ),
  play: async ({ canvasElement }) => {
    within(canvasElement).getByRole('button', { name: 'Actions' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await screen.findByRole('menu', {}, LAZY);
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Copy' })).toHaveFocus());
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Copy ID and title' })).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(run).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** Arrow keys walk the items, Enter runs one and closes the menu. */
export const interactionKeyboard: Story = {
  play: async ({ canvasElement }) => {
    within(canvasElement).getByRole('button', { name: 'Actions' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    await screen.findByRole('menu', {}, LAZY);
    // Base UI highlights the first entry a frame after the menu shows; a key before that is lost.
    await waitFor(() => expect(screen.getAllByRole('menuitem')[0]).toHaveFocus());
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(run).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
