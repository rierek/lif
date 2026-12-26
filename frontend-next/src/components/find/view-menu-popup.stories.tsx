import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { expect, fn, screen, within } from 'storybook/test';
import { Button } from '@/components/ui/button';
import { itemTableColumns, NO_BLOCKED } from '@/components/items-table/columns';
import { buildWorkflow } from '@/lib/workflow';
import { workflow } from '@/testing/items';
import { columnsOf } from './view-menu';
import { ViewMenuPopup } from './view-menu-popup';

const columns = columnsOf(itemTableColumns(buildWorkflow(workflow), NO_BLOCKED), (id) => id !== 'tags', () => undefined, fn(), undefined);

/** The popup open at its button, as ViewMenu shows it once its code has loaded. */
function Open(args: Omit<React.ComponentProps<typeof ViewMenuPopup>, 'popup'>) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button ref={trigger} onClick={() => setOpen(!open)}>
        Columns
      </Button>
      <ViewMenuPopup popup={{ open, onOpenChange: setOpen, trigger, highlight: null }} {...args} />
    </>
  );
}

const meta = {
  title: 'Molecules/ViewMenuPopup',
  component: ViewMenuPopup,
  parameters: { layout: 'padded' },
  argTypes: { popup: { control: false } },
  args: { popup: undefined as never, columns },
  render: ({ popup: _popup, ...args }) => <Open {...args} />
} satisfies Meta<typeof ViewMenuPopup>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The columns of the table: a column that is hidden is unchecked. */
export const Default: Story = {
  play: async () => {
    const group = within(await screen.findByRole('group', { name: 'Columns' }));
    await expect(group.getByRole('menuitemcheckbox', { name: 'Tags' })).not.toBeChecked();
    await expect(group.getByRole('menuitemcheckbox', { name: 'Title' })).toBeChecked();
  }
};
