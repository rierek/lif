import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { items, workflow } from '@/testing/items';
import { TreeRow } from './tree-row';

const archive = new Set(workflow.statuses.filter((s) => s.archive).map((s) => s.name));

/** The sample items in tree order, each with its depth and, for a container, the progress of its children. */
function flatten(parentId: string | null, depth: number): { row: (typeof items)[number]; depth: number; progress?: { done: number; total: number } }[] {
  return items
    .filter((item) => item.parentId === parentId)
    .flatMap((row) => {
      const children = items.filter((item) => item.parentId === row.id);
      const progress = children.length ? { done: children.filter((child) => archive.has(child.status)).length, total: children.length } : undefined;
      return [{ row, depth, progress }, ...flatten(row.id, depth + 1)];
    });
}
const tree = flatten(null, 0);

const meta = {
  title: 'Molecules/TreeRow',
  component: TreeRow,
  tags: ['autodocs'],
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div role="treegrid" aria-label="Items" className="max-w-4xl">
        <Story />
      </div>
    )
  ],
  args: { row: items[1], depth: 1, progress: { done: 0, total: 3 }, expanded: true, onToggle: fn(), onOpen: fn() }
} satisfies Meta<typeof TreeRow>;
export default meta;

type Story = StoryObj<typeof meta>;

/** One container row. Enter on the row opens it; the toggle only expands and collapses. */
export const Ready: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: `Collapse ${items[1].title}` }));
    await expect(args.onToggle).toHaveBeenCalledOnce();
    await expect(args.onOpen).not.toHaveBeenCalled();
    canvas.getByRole('row').focus();
    await userEvent.keyboard('{Enter}');
    await expect(args.onOpen).toHaveBeenCalledWith(items[1].id);
  }
};

/** The sample items in tree order, depth 0 to 3: guide lines, long titles that truncate (the full title is the tooltip), done rows dimmed, the third row current. */
export const Tree: Story = {
  render: ({ onOpen }) => (
    <>
      {tree.map(({ row, depth, progress }, index) => (
        <TreeRow key={row.id} row={row} depth={depth} progress={progress} expanded={progress ? true : undefined} onToggle={progress ? fn() : undefined} current={index === 2} onOpen={onOpen} />
      ))}
    </>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getAllByRole('row')).toHaveLength(items.length));
    await expect(Math.max(...canvas.getAllByRole('row').map((row) => Number(row.getAttribute('aria-level'))))).toBe(4);
    await expect(canvas.getAllByRole('row').filter((row) => row.getAttribute('aria-current') === 'true')).toHaveLength(1);
    const long = items.find((item) => item.title.startsWith('Collect every'))!;
    await expect(canvas.getByTitle(long.title)).toHaveClass('truncate');
    await userEvent.click(canvas.getByText(long.id));
    await expect(args.onOpen).toHaveBeenCalledWith(long.id);
  }
};
