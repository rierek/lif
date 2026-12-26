import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { connection } from '@/lib/client';
import { startLiveStore } from '@/lib/live';
import { reset } from '@/testing/fake-client';
import { items, workflow } from '@/testing/items';
import { BulkBar } from './bulk-bar';

// The first status of the sample workflow that is done work.
const finished = workflow.statuses.find((entry) => entry.archive)!.name;

const meta = {
  title: 'Organisms/BulkBar',
  component: BulkBar,
  parameters: { layout: 'padded' },
  args: { checked: new Set(['demo-t006', 'demo-t007']), rows: items, hidden: false, onCheckedChange: fn(), onKeep: fn() },
  beforeEach: ({ parameters }) => {
    reset(items);
    if (parameters.stale) {
      connection.lost();
      return;
    }
    return startLiveStore();
  }
} satisfies Meta<typeof BulkBar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The bar of two checked items: the count, Clear and the menus of the fields. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 selected')).toBeVisible();
    for (const name of ['Status', 'Type', 'Priority', 'Tags', 'Parent', 'Blocked by', 'Blocking']) await expect(canvas.getByRole('button', { name })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(args.onCheckedChange).toHaveBeenCalledWith(new Set());
  }
};

/** One of the two checked items is finished: "Archive" says how many it takes. */
export const varSomeFinished: Story = {
  args: { rows: items.map((row) => (row.id === 'demo-t006' ? { ...row, status: finished } : row)) },
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByRole('button', { name: 'Archive 1 of 2' });
    await expect(button).not.toHaveAttribute('aria-disabled');
  }
};

/** A checked item that the rows do not show is unchecked: the bar counts only what the list shows. */
export const stateRowLeft: Story = {
  args: { rows: items.filter((row) => row.id !== 'demo-t007') },
  play: async ({ canvasElement, args }) => {
    await expect(within(canvasElement).getByText('1 selected')).toBeVisible();
    await waitFor(() => expect(args.onCheckedChange).toHaveBeenCalledWith(new Set(['demo-t006'])));
  }
};

/** The rows may be old: every menu is off and the bar says why. */
export const stateStale: Story = {
  parameters: { stale: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Status' })).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.getByTestId('bulk-blocked')).toHaveTextContent('Changes are paused');
  }
};
