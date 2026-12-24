import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { EMPTY_STATE, toTableView } from '@/components/data-view/data-view';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import { buildWorkflow } from '@/lib/workflow';
import { workflow } from '@/testing/items';
import { ViewSettingsMenu } from './view-settings-menu';

// The menu loads on the first press of the cog (useMenuTrigger): the first story to open it waits for its chunk.
const LAZY = { timeout: 10000 };

const columns = { columns: itemTableColumns(buildWorkflow(workflow), NO_BLOCKED), view: toTableView(EMPTY_STATE), onView: fn() };
const options = [
  { label: 'Hide done', checked: false, onChange: fn() },
  { label: 'Fold completed runs', checked: true, onChange: fn() }
];

const meta = {
  title: 'Molecules/ViewSettingsMenu',
  component: ViewSettingsMenu,
  parameters: { layout: 'padded' },
  args: { columns, options }
} satisfies Meta<typeof ViewSettingsMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The cog named "View settings"; it opens the menu of everything that tunes the view. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'View settings' })).toHaveAttribute('aria-haspopup', 'menu');
  }
};

/** The Roadmap view has no columns: the menu holds the options only. */
export const varOptionsOnly: Story = {
  args: { columns: undefined },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'View settings' }));
    await screen.findByRole('group', { name: 'Options' }, LAZY);
    await expect(screen.queryByRole('group', { name: 'Columns' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    // The accessibility check runs after the play: wait until the closed menu has left the page with its focus guards.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};

/** A column is hidden and shown again, an option is switched; the menu stays open, so several can be set in one go. */
export const interactionSettings: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'View settings' }));
    const columnsGroup = within(await screen.findByRole('group', { name: 'Columns' }, LAZY));
    await expect(columnsGroup.getAllByRole('menuitemcheckbox').length).toBe(args.columns!.columns.length);
    await userEvent.click(columnsGroup.getByRole('menuitemcheckbox', { name: 'Status' }));
    await expect(args.columns!.onView).toHaveBeenCalledWith(expect.objectContaining({ hidden: expect.arrayContaining(['status']) }));
    const optionsGroup = within(screen.getByRole('group', { name: 'Options' }));
    await expect(optionsGroup.getByRole('menuitemcheckbox', { name: 'Fold completed runs' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(optionsGroup.getByRole('menuitemcheckbox', { name: 'Hide done' }));
    await expect(args.options![0]!.onChange).toHaveBeenCalledWith(true);
    await userEvent.keyboard('{Escape}');
    // The accessibility check runs after the play: wait until the closed menu has left the page with its focus guards.
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
};
