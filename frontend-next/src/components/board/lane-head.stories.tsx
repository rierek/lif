import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { itemActions } from '@/lib/interactions';
import { boardRows, boardStatus } from '@/testing/board';
import { LaneHead } from './lane-head';

const epic = boardRows.find((row) => row.id === 'bd-e01')!;
const priority = boardRows.find((row) => row.id === 'bd-b03')!.priority!;

const meta = {
  title: 'Molecules/LaneHead',
  component: LaneHead,
  parameters: { layout: 'padded' },
  args: {
    heading: { label: epic.title, item: epic, count: 21, done: 9, total: 21 },
    laneKey: epic.id,
    open: true,
    tabbable: true,
    onToggle: fn(),
    actions: itemActions(epic.id, { open: fn(), edit: fn(), scope: fn() })
  }
} satisfies Meta<typeof LaneHead>;
export default meta;

type Story = StoryObj<typeof meta>;

/** A container lane: fold button with type glyph, title and count, then status, progress and the menu of the container. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const fold = canvas.getByRole('button', { name: `${epic.title}, 21 cards` });
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('progressbar', { name: `${epic.title}: 9 of 21 done` })).toBeInTheDocument();
    await userEvent.click(fold);
    await expect(args.onToggle).toHaveBeenCalled();
  }
};

/** A finished container says so with its status. */
export const varFinishedContainer: Story = {
  args: { heading: { label: epic.title, item: { ...epic, status: boardStatus.completed }, count: 9, done: 9, total: 9 } }
};

/** A lane of a priority: its symbol and name, no status and no menu. */
export const varPriority: Story = {
  args: { heading: { label: priority, priority, count: 4, done: 1, total: 5 }, laneKey: priority, actions: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button', { name: /^Actions for/ })).toBeNull();
  }
};

/** The cards below no container of the grouped type. */
export const varNoContainer: Story = {
  args: { heading: { label: 'No epic', count: 6, done: 1, total: 6 }, laneKey: 'none', actions: undefined }
};

/** A folded lane keeps its head and counts. */
export const stateLaneFolded: Story = {
  args: { open: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: `${epic.title}, 21 cards` })).toHaveAttribute('aria-expanded', 'false');
  }
};

/** Narrow, beside a drawer: the numbers come later than the head, up to seven figures of them, and the menu stays where it is. */
export const stateNumbersLate: Story = {
  render: (args) => (
    <div className="w-100">
      <LaneHead {...args} width={400} heading={{ ...args.heading, done: undefined, total: undefined }} />
      <LaneHead {...args} width={400} heading={{ ...args.heading, done: 110, total: 220 }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const [late, there] = within(canvasElement).getAllByRole('button', { name: /^Actions for/ });
    await expect(late!.getBoundingClientRect().x).toBe(there!.getBoundingClientRect().x);
  }
};
