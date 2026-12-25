import type { Meta, StoryObj } from '@storybook/react-vite';
import { Settings } from 'lucide-react';
import { useRef, useState } from 'react';
import { expect, fn, screen, within } from 'storybook/test';
import { EMPTY_STATE, toTableView } from '@/components/data-view/data-view';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import { Button } from '@/components/ui/button';
import { buildWorkflow } from '@/lib/workflow';
import { workflow } from '@/testing/items';
import { ViewSettingsPopup } from './view-settings-popup';

const wf = buildWorkflow(workflow);

/** The popup open at a cog, as ViewSettingsMenu shows it once its code has loaded. */
function Open(args: Pick<React.ComponentProps<typeof ViewSettingsPopup>, 'choice' | 'columns' | 'options'>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={trigger} icon={Settings} label="View settings" onClick={() => setOpen(!open)} />
      <ViewSettingsPopup popup={{ open, onOpenChange: setOpen, trigger, highlight: null }} {...args} />
    </>
  );
}

const meta = {
  title: 'Molecules/ViewSettingsPopup',
  component: ViewSettingsPopup,
  parameters: { layout: 'padded' },
  argTypes: { popup: { control: false } },
  args: {
    popup: { open: true, onOpenChange: fn(), trigger: { current: null }, highlight: null },
    columns: { columns: itemTableColumns(wf, NO_BLOCKED), view: { ...toTableView(EMPTY_STATE), hidden: ['priority'] }, onView: fn() },
    options: [
      { label: 'Hide done', checked: false, onChange: fn() },
      { label: 'Fold completed runs', checked: true, onChange: fn() }
    ]
  },
  render: (args) => <Open choice={args.choice} columns={args.columns} options={args.options} />
} satisfies Meta<typeof ViewSettingsPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Two groups with a label each and a line between them: the columns (a hidden one is unchecked), then the options. */
export const Default: Story = {
  play: async () => {
    const columns = within(await screen.findByRole('group', { name: 'Columns' }));
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Priority' })).toHaveAttribute('aria-checked', 'false');
    await expect(columns.getByRole('menuitemcheckbox', { name: 'Status' })).toHaveAttribute('aria-checked', 'true');
    const options = within(screen.getByRole('group', { name: 'Options' }));
    await expect(options.getAllByRole('menuitemcheckbox').map((o) => o.textContent)).toEqual(['Hide done', 'Fold completed runs']);
    await expect(screen.getByRole('separator')).toBeInTheDocument();
  }
};

/** A setting with one value of several stands first, as the Board's "Group by". */
export const varChoice: Story = {
  args: { choice: { label: 'Group by', value: '', options: [{ value: '', label: 'None' }, { value: 'priority', label: 'Priority' }], onPick: fn() }, columns: undefined },
  play: async ({ args }) => {
    const group = within(await screen.findByRole('group', { name: 'Group by' }));
    await expect(group.getByRole('menuitemradio', { name: 'None' })).toBeChecked();
    group.getByRole('menuitemradio', { name: 'Priority' }).click();
    await expect(args.choice!.onPick).toHaveBeenCalledWith('priority');
  }
};

/** Only one column shows: it stays, its item is disabled. */
export const stateLastColumn: Story = {
  args: { columns: { columns: itemTableColumns(wf, NO_BLOCKED).slice(0, 2), view: { ...toTableView(EMPTY_STATE), hidden: [itemTableColumns(wf, NO_BLOCKED)[1]!.id] }, onView: fn() }, options: undefined },
  play: async () => {
    const columns = within(await screen.findByRole('group', { name: 'Columns' }));
    const [first] = columns.getAllByRole('menuitemcheckbox');
    await expect(first).toHaveAttribute('aria-disabled', 'true');
    await expect(screen.queryByRole('separator')).toBeNull();
  }
};
