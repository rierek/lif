import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { items } from '@/testing/items';
import { TrashList, type TrashEntry } from './trash-list';

const entry = (id: string, deletedAt: string): TrashEntry => {
  const { title, type } = items.find((row) => row.id === id)!;
  return { id, title, type, deletedAt };
};
const ENTRIES = [entry('demo-t012', '2026-12-20T09:30:00Z'), entry('demo-f011', '2026-12-19T09:30:00Z'), entry('demo-t015', '2026-12-14T09:30:00Z')];

const meta = {
  title: 'Organisms/TrashList',
  component: TrashList,
  parameters: { layout: 'padded' },
  args: { entries: ENTRIES, restoring: new Set<string>(), onRestore: fn() }
} satisfies Meta<typeof TrashList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One line per deleted item: type, title, ID, when it was deleted and a Restore button named for the item. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId('trashed-item')).toHaveLength(3);
    await expect(canvas.getByRole('button', { name: `Restore ${ENTRIES[0]!.title}` })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: `Restore ${ENTRIES[1]!.title}` }));
    await expect(args.onRestore).toHaveBeenCalledWith(ENTRIES[1]);
  }
};

/** Nothing in the trash: one sentence. */
export const varEmpty: Story = {
  args: { entries: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText('The trash is empty.')).toBeVisible();
  }
};

/** A Restore is on its way: that item's button is off. */
export const stateRestoring: Story = {
  args: { restoring: new Set(['demo-f011']) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: `Restore ${ENTRIES[1]!.title}` })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: `Restore ${ENTRIES[0]!.title}` })).toBeEnabled();
  }
};
