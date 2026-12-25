import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { items } from '@/testing/items';
import { ArchiveBar } from './archive-bar';

const meta = {
  title: 'Organisms/ArchiveBar',
  component: ArchiveBar,
  parameters: { layout: 'padded' },
  args: { checked: new Set(['demo-t006', 'demo-t007']), rows: items, onCheckedChange: fn(), onKeep: fn(), titleOf: (id: string) => id }
} satisfies Meta<typeof ArchiveBar>;
export default meta;

type Story = StoryObj<typeof meta>;

/** The bar of two checked archived items: the count, Clear and "Unarchive". */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2 selected')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Unarchive' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }));
    await expect(args.onCheckedChange).toHaveBeenCalledWith(new Set());
  }
};
