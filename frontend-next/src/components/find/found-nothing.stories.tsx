import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { EMPTY_STATE } from '@/components/data-view/data-view';
import { FoundNothing } from './found-nothing';

const meta = {
  title: 'Molecules/FoundNothing',
  component: FoundNothing,
  parameters: { layout: 'padded' },
  args: { state: { ...EMPTY_STATE, search: 'drawer', blocked: true }, onChange: fn() }
} satisfies Meta<typeof FoundNothing>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A search and a filter found nothing: drop the search, or clear everything. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Clear search' }));
    await expect(args.onChange).toHaveBeenCalledWith({ ...args.state, search: '' });
    await expect(canvas.getByRole('button', { name: 'Clear all, scope included' })).toBeInTheDocument();
  }
};

/** Only filters narrow the view: one way out. */
export const varFiltersOnly: Story = {
  args: { state: { ...EMPTY_STATE, blocking: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('button')).toHaveLength(1);
  }
};
