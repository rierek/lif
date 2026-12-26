import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent, waitFor, within } from 'storybook/test';
import { boardStatus } from '@/testing/board';
import { ColumnMenu } from './column-menu';
import type { ColumnEntries } from './column-menu-popup';

const run = { showAll: fn(), archive: fn(), left: fn(), right: fn(), hide: fn() };

const meta = {
  title: 'Molecules/ColumnMenu',
  component: ColumnMenu,
  parameters: { layout: 'padded' },
  args: {
    name: `${boardStatus.completed}, 12 cards, column menu`,
    children: boardStatus.completed,
    entries: (): ColumnEntries => ({
      actions: [
        { label: 'Show all in the list', run: run.showAll },
        { label: 'Archive all 12', run: run.archive }
      ],
      move: { left: run.left, right: run.right },
      hide: { run: run.hide }
    })
  }
} satisfies Meta<typeof ColumnMenu>;
export default meta;

type Story = StoryObj<typeof meta>;

/** Opens the menu of the head, and returns the head. */
const open = async (canvasElement: HTMLElement) => {
  const head = within(canvasElement).getByRole('button', { name: /, column menu$/ });
  await userEvent.click(head);
  await screen.findByRole('menu');
  return head;
};
const entries = () => screen.getAllByRole('menuitem').map((item) => item.textContent);
/** Closes the menu and waits until it has gone, with the focus guards it brought. */
const close = async () => {
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
};

/** The menu of a finished column of the Board: what the column does, then its place. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const head = await open(canvasElement);
    await expect(entries()).toEqual(['Show all in the list', 'Archive all 12', 'Move left', 'Move right', 'Hide column']);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Archive all 12' }));
    await expect(run.archive).toHaveBeenCalledWith(head);
  }
};

/** The only column: it cannot move, and it stays. */
export const stateLastColumn: Story = {
  args: { entries: () => ({ move: {}, hide: { run: run.hide, off: 'The last column stays.' } }) },
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    for (const name of ['Move left', 'Move right', 'Hide column']) await expect(screen.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
    await expect(screen.getByRole('menuitem', { name: 'Hide column' })).toHaveAccessibleDescription('The last column stays.');
    await close();
  }
};

/** The cards are on their way into the archive. */
export const stateArchiving: Story = {
  args: { entries: () => ({ actions: [{ label: 'Archiving…', off: true, run: run.archive }], move: { right: run.right }, hide: { run: run.hide } }) },
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await expect(screen.getByRole('menuitem', { name: 'Archiving…' })).toHaveAttribute('aria-disabled', 'true');
    await close();
  }
};

/** An action that cannot run now says why under its label. */
export const stateOff: Story = {
  args: { entries: () => ({ actions: [{ label: 'Archive all 5001', off: 'At most 5,000 items at a time. Narrow the board with a filter.', run: run.archive }] }) },
  play: async ({ canvasElement }) => {
    await open(canvasElement);
    await expect(screen.getByRole('menuitem', { name: 'Archive all 5001' })).toHaveAccessibleDescription('At most 5,000 items at a time. Narrow the board with a filter.');
    await close();
  }
};
