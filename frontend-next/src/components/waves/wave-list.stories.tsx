import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { boardOf, fair, FAIR } from '@/testing/waves';
import { WaveList } from './wave-list';

const meta = {
  title: 'Organisms/WaveList',
  component: WaveList,
  parameters: { layout: 'padded' },
  args: { board: boardOf(fair, FAIR), matched: null, critical: true, onOpen: fn() }
} satisfies Meta<typeof WaveList>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One section per wave, the items nothing links last; the rows on the critical path say so. */
export const Default: Story = {
  play: async ({ canvas, args }) => {
    const headings = canvas.getAllByRole('heading').map((heading) => heading.textContent);
    await expect(headings).toEqual(['Wave 1(1)', 'Wave 2(2)', 'Wave 3(1)', 'Wave 4(1)', 'Not linked(1)']);
    await expect(canvas.getAllByText('Critical path', { ignore: 'title' })).toHaveLength(4);
    await userEvent.click(canvas.getByText('Send the invitations'));
    await expect(args.onOpen).toHaveBeenCalledWith('demo-w05');
  }
};

/** A search or filter leaves out the other rows, and a wave without a row goes with them. */
export const stateFiltered: Story = {
  args: { matched: new Set(['demo-w03', 'demo-w05']), critical: false },
  play: async ({ canvasElement }) => {
    const list = within(canvasElement);
    await expect(list.getAllByRole('heading').map((heading) => heading.textContent)).toEqual(['Wave 2(1)', 'Wave 4(1)']);
    await expect(list.queryByText('Critical path', { ignore: 'title' })).toBeNull();
  }
};
